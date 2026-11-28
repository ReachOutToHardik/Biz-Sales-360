import { promises as fs } from "fs";
import path from "path";
import { sbAdmin } from "./supabase";
import { normalizeDb, type Db } from "./types";

/*
 * Business data lives in proper tables (clients, staff, orders + order_team, invoices, payments,
 * work_logs, expenses, settings; see supabase/tables.sql). The app still works with one `Db` object:
 * reads come from load_db() in one call, and a save sends only the rows that changed to
 * save_changes(), which applies them in one transaction and bumps app_meta.rev. If someone saved
 * in between, it fails with "stale" and nothing is written.
 *
 * Until tables.sql has been run, the old single-document table (app_data) is used. The first time
 * the new tables are seen empty, the app_data document is copied into them automatically.
 */

export class StaleError extends Error {}

// ---------- App fields <-> table columns ----------
type FieldMap = [field: string, column: string][];
const M: Record<string, FieldMap> = {
  clients: [["id", "id"], ["name", "name"], ["contact", "contact"], ["phone", "phone"], ["email", "email"], ["gstin", "gstin"], ["city", "city"], ["address", "address"], ["creditDays", "credit_days"]],
  staff: [["id", "id"], ["name", "name"], ["role", "role"], ["rate", "hourly_rate"], ["monthly", "monthly_cost"], ["phone", "phone"], ["email", "email"], ["active", "active"], ["access", "access"], ["authId", "auth_id"]],
  orders: [["id", "id"], ["no", "order_no"], ["date", "date"], ["clientId", "client_id"], ["material", "service"], ["site", "site"], ["qty", "qty"], ["rate", "rate"], ["status", "status"], ["delivery", "target_date"], ["notes", "notes"]],
  invoices: [["id", "id"], ["no", "invoice_no"], ["date", "date"], ["due", "due_date"], ["clientId", "client_id"], ["orderId", "order_id"], ["material", "service"], ["vehicle", "reference"], ["qty", "qty"], ["rate", "rate"], ["gst", "gst"], ["other", "other"], ["notes", "notes"]],
  payments: [["id", "id"], ["invoiceId", "invoice_id"], ["date", "date"], ["amount", "amount"], ["mode", "mode"], ["ref", "ref"], ["notes", "notes"]],
  work_logs: [["id", "id"], ["orderId", "order_id"], ["staffId", "staff_id"], ["date", "date"], ["hours", "hours"], ["rate", "hourly_rate"], ["task", "task"], ["notes", "notes"], ["status", "status"], ["by", "entered_by"], ["createdAt", "created_at"]],
  expenses: [["id", "id"], ["orderId", "order_id"], ["staffId", "staff_id"], ["date", "date"], ["category", "category"], ["amount", "amount"], ["notes", "notes"]],
  settings: [["company", "company"], ["address", "address"], ["gstin", "gstin"], ["phone", "phone"], ["email", "email"], ["unit", "unit"], ["defaultGst", "default_gst"], ["creditDays", "credit_days"], ["invPrefix", "inv_prefix"], ["ordPrefix", "ord_prefix"], ["nextInv", "next_inv"], ["nextOrd", "next_ord"], ["workDays", "work_days"], ["workHours", "work_hours"], ["weeklyOff", "weekly_off"]],
};
/** Db key for each table. */
const KEYS: [table: string, key: keyof Db][] = [["clients", "clients"], ["staff", "staff"], ["orders", "orders"], ["invoices", "invoices"], ["payments", "payments"], ["work_logs", "workLogs"], ["expenses", "expenses"]];

type Row = Record<string, unknown>;
/** App object -> table row. Empty strings become null; unknown fields are dropped. */
function toRow(table: string, o: Row): Row {
  const r: Row = {};
  for (const [f, c] of M[table]) {
    const v = o[f];
    r[c] = v === undefined || v === "" ? null : v;
  }
  if (table === "orders") r.team = [...new Set(((o.team as string[]) ?? []).filter(Boolean))].sort();
  return r;
}
/** Table row -> app object. Nulls are left out. */
function fromRow(table: string, r: Row): Row {
  const o: Row = {};
  for (const [f, c] of M[table]) if (r[c] !== null && r[c] !== undefined) o[f] = r[c];
  if (table === "orders") o.team = (r.team as string[]) ?? [];
  return o;
}

function fromTables(data: Row): Db {
  const d: Row = { rev: Number(data.rev) || 0, settings: data.settings ? fromRow("settings", data.settings as Row) : undefined };
  for (const [t, k] of KEYS) d[k] = ((data[t] as Row[]) ?? []).map((r) => fromRow(t, r));
  return { ...normalizeDb(d as Partial<Db>), rev: Number(data.rev) || 0 };
}

/** Rows that changed between two versions of the data, per table. */
function diff(prev: Db, next: Db) {
  const changes: Record<string, unknown> = {};
  let n = 0;
  for (const [t, k] of KEYS) {
    const before = new Map((prev[k] as unknown as Row[]).map((o) => [String(o.id), JSON.stringify(toRow(t, o))]));
    const nextRows = (next[k] as unknown as Row[]).map((o) => toRow(t, o));
    const ids = new Set(nextRows.map((r) => String(r.id)));
    const upsert = nextRows.filter((r) => before.get(String(r.id)) !== JSON.stringify(r));
    const del = [...before.keys()].filter((id) => !ids.has(id));
    if (upsert.length || del.length) changes[t] = { upsert, delete: del };
    n += upsert.length + del.length;
  }
  const s1 = JSON.stringify(toRow("settings", prev.settings as unknown as Row));
  const s2 = toRow("settings", next.settings as unknown as Row);
  if (s1 !== JSON.stringify(s2)) { changes.settings = s2; n++; }
  return { changes, n };
}

// ---------- Which storage is in use ----------
let mode: "tables" | "legacy" | null = null;
let checkedAt = 0;
const missing = (msg: string) => /load_db|save_changes|schema cache|does not exist|PGRST202/i.test(msg);

async function loadTables(): Promise<Db | null> {
  const { data, error } = await sbAdmin().rpc("load_db");
  if (error) {
    if (missing(error.message)) return null;
    throw new Error("Supabase: " + error.message);
  }
  return fromTables(data as Row);
}

async function saveTables(next: Db, prev: Db): Promise<number> {
  const { changes, n } = diff(prev, next);
  if (!n) return prev.rev ?? 0;
  const { data, error } = await sbAdmin().rpc("save_changes", { p_base_rev: prev.rev ?? 0, p_changes: changes });
  if (error) {
    if (/stale/i.test(error.message)) throw new StaleError();
    throw new Error("Supabase: " + error.message);
  }
  backupOncePerDay(prev).catch(() => undefined);
  return Number(data);
}

/** First run after tables.sql: copy the old single document into the tables. */
async function importLegacy(empty: Db): Promise<Db> {
  const old = await readLegacyRow();
  if (!old || (!old.db.clients.length && !old.db.orders.length)) return empty;
  try {
    await saveTables(old.db, { ...empty, rev: 0 });
  } catch (e) {
    if (!(e instanceof StaleError)) throw e; // another request copied it first
  }
  return (await loadTables())!;
}

export async function readDb(): Promise<Db> {
  if (mode !== "legacy" || Date.now() - checkedAt > 60_000) {
    checkedAt = Date.now();
    const db = await loadTables();
    if (db) {
      mode = "tables";
      if (!db.rev && !db.clients.length && !db.orders.length && !db.staff.length) return importLegacy(db);
      return db;
    }
    mode = "legacy";
  }
  return readLegacy();
}

export async function writeDb(db: Db, baseRev?: number): Promise<number> {
  const cur = await readDb();
  if (baseRev !== undefined && baseRev !== cur.rev) throw new StaleError();
  return mode === "tables" ? saveTables(db, cur) : legacyCas(db, cur.rev ?? 0, cur);
}

export async function mutateDb<T>(fn: (db: Db) => T): Promise<T> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const cur = await readDb();
    const draft = structuredClone(cur);
    const out = fn(draft);
    try {
      if (mode === "tables") await saveTables(draft, cur);
      else await legacyCas(draft, cur.rev ?? 0, cur);
      return out;
    } catch (e) {
      if (!(e instanceof StaleError)) throw e;
    }
  }
  throw new Error("Busy, please try again");
}

/** One full copy of the data per day in app_backups, in case something needs to be undone. */
async function backupOncePerDay(prev: Db) {
  const day = new Date().toISOString().slice(0, 10);
  const sb = sbAdmin();
  const { count } = await sb.from("app_backups").select("id", { count: "exact", head: true }).gte("created_at", day);
  if (!count) await sb.from("app_backups").insert({ data: prev });
}

// ---------- Old storage: the whole database as one JSON document in app_data ----------
const ROW = "main";

async function readLegacyRow(): Promise<{ db: Db; rev: number } | null> {
  const { data, error } = await sbAdmin().from("app_data").select("data, rev").eq("id", ROW).maybeSingle();
  if (error) throw new Error("Supabase: " + error.message);
  if (!data) return null;
  return { db: normalizeDb(data.data as Db), rev: Number(data.rev) };
}

async function readLegacy(): Promise<Db> {
  let row = await readLegacyRow();
  if (!row) {
    let db = normalizeDb(null);
    try {
      db = normalizeDb(JSON.parse(await fs.readFile(path.join(process.cwd(), "data", "db.json"), "utf8")));
    } catch {
      /* nothing local to bring over */
    }
    const { error } = await sbAdmin().from("app_data").insert({ id: ROW, data: { ...db, rev: 0 }, rev: 0 });
    if (error && !/duplicate key/i.test(error.message)) throw new Error("Supabase: " + error.message);
    row = (await readLegacyRow())!;
  }
  return { ...row.db, rev: row.rev };
}

async function legacyCas(next: Db, baseRev: number, prev: Db): Promise<number> {
  const rev = baseRev + 1;
  const { data, error } = await sbAdmin()
    .from("app_data")
    .update({ data: { ...normalizeDb(next), rev }, rev, updated_at: new Date().toISOString() })
    .eq("id", ROW)
    .eq("rev", baseRev)
    .select("rev");
  if (error) throw new Error("Supabase: " + error.message);
  if (!data?.length) throw new StaleError();
  backupOncePerDay(prev).catch(() => undefined);
  return rev;
}
