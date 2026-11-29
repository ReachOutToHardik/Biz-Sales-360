import { NextResponse } from "next/server";
import { sessionFrom, staffAllowed, type Session } from "@/lib/auth";
import { pad, shiftDay, today, uid } from "@/lib/calc";
import { mutateDb, readDb } from "@/lib/store";
import type { Db, WorkLog } from "@/lib/types";

export const dynamic = "force-dynamic";

/*
 * Limited data for the Team and Project manager screens. Never includes invoices, payments,
 * salaries or hourly rates. Team members only see their own orders and their own entries.
 */

const BACKDATE_DAYS = 14; // how far back a team member may add or change entries
const isActive = (s: string) => s !== "Completed" && s !== "Cancelled";

async function who(req: Request) {
  const s = await sessionFrom(req);
  if (!s || s.role === "admin" || !s.staffId) return null;
  const db = await readDb();
  const me = db.staff.find((p) => p.id === s.staffId);
  if (!staffAllowed(me, s.role)) return null;
  return { s: s as Session & { staffId: string }, db, me: me! };
}

function view(db: Db, s: Session & { staffId: string }) {
  const me = db.staff.find((p) => p.id === s.staffId)!;
  const client = (id: string) => db.clients.find((c) => c.id === id)?.name ?? "—";
  const settings = { company: db.settings.company, workHours: db.settings.workHours, weeklyOff: db.settings.weeklyOff };
  const log = (w: WorkLog) => ({ id: w.id, orderId: w.orderId, staffId: w.staffId, date: w.date, hours: w.hours, task: w.task, notes: w.notes, status: w.status, by: w.by, createdAt: w.createdAt });
  const since = shiftDay(today(), s.role === "team" ? -90 : -400);
  if (s.role === "team") {
    return {
      role: "team" as const,
      me: { id: me.id, name: me.name, role: me.role },
      settings,
      orders: db.orders
        .filter((o) => isActive(o.status) && o.team?.includes(me.id))
        .map((o) => ({ id: o.id, no: o.no, material: o.material, site: o.site, client: client(o.clientId), status: o.status })),
      logs: db.workLogs.filter((w) => w.staffId === me.id && w.date >= since).map(log),
    };
  }
  return {
    role: "manager" as const,
    me: { id: me.id, name: me.name, role: me.role },
    settings,
    orders: db.orders
      .map((o) => ({ id: o.id, no: o.no, material: o.material, site: o.site, client: client(o.clientId), status: o.status, date: o.date, team: o.team ?? [] })),
    staff: db.staff.filter((p) => p.active).map((p) => ({ id: p.id, name: p.name, role: p.role })),
    // Names only, so the manager can pick the client when starting a project
    clients: db.clients.map((c) => ({ id: c.id, name: c.name, gstin: c.gstin })).sort((a, b) => a.name.localeCompare(b.name)),
    us: { name: db.settings.company, gstin: db.settings.gstin, phone: db.settings.phone, email: db.settings.email },
    logs: db.workLogs.filter((w) => w.date >= since).map(log),
    // All-time hours per order and per person on each order (the logs above only go back ~13 months)
    totals: db.workLogs.reduce(
      (t, w) => {
        const o = (t[w.orderId] ??= { hours: 0, entries: 0, first: w.date, last: w.date, people: {} as Record<string, number> });
        o.hours += w.hours;
        o.entries++;
        if (w.date < o.first) o.first = w.date;
        if (w.date > o.last) o.last = w.date;
        o.people[w.staffId] = (o.people[w.staffId] ?? 0) + w.hours;
        return t;
      },
      {} as Record<string, { hours: number; entries: number; first: string; last: string; people: Record<string, number> }>,
    ),
  };
}

export async function GET(req: Request) {
  const w = await who(req);
  if (!w) return NextResponse.json({ error: "Please log in" }, { status: 401 });
  // Project manager: every entry ever logged on one order, for its project page
  const orderId = new URL(req.url).searchParams.get("order");
  if (orderId) {
    if (w.s.role !== "manager") return NextResponse.json({ error: "Not allowed" }, { status: 403 });
    const logs = w.db.workLogs
      .filter((x) => x.orderId === orderId)
      .map((x) => ({ id: x.id, orderId: x.orderId, staffId: x.staffId, date: x.date, hours: x.hours, task: x.task, notes: x.notes, status: x.status, by: x.by, createdAt: x.createdAt }));
    return NextResponse.json({ logs });
  }
  return NextResponse.json(view(w.db, w.s));
}

type NewProject = {
  clientId?: string;
  newClient?: { name?: string; contact?: string; phone?: string; email?: string; gstin?: string; city?: string; address?: string };
  service?: string; site?: string; date?: string; target?: string; fee?: number; notes?: string; team?: string[];
};
type Body = { action?: string; id?: string; orderId?: string; date?: string; hours?: number; task?: string; notes?: string; status?: string; team?: string[]; project?: NewProject };
const isDay = (d?: string) => !!d && /^\d{4}-\d{2}-\d{2}$/.test(d);
const cut = (v: unknown, n: number) => String(v ?? "").trim().slice(0, n);

export async function POST(req: Request) {
  const w = await who(req);
  if (!w) return NextResponse.json({ error: "Please log in" }, { status: 401 });
  const b = (await req.json().catch(() => ({}))) as Body;
  const { s } = w;
  const bad = (error: string) => NextResponse.json({ error }, { status: 400 });

  let created = "";
  try {
    await mutateDb((db) => {
      const me = db.staff.find((p) => p.id === s.staffId)!;

      if (s.role === "team" && (b.action === "addLog" || b.action === "editLog")) {
        const order = db.orders.find((o) => o.id === b.orderId);
        if (!order || !isActive(order.status) || !order.team?.includes(me.id)) throw new Error("This order isn't assigned to you");
        const date = String(b.date ?? "");
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today() || date < shiftDay(today(), -BACKDATE_DAYS))
          throw new Error(`You can log work for today and the last ${BACKDATE_DAYS} days`);
        const hours = Number(b.hours);
        if (!(hours > 0 && hours <= 24)) throw new Error("Hours must be between 0.5 and 24");
        const task = String(b.task ?? "").trim().slice(0, 60);
        const notes = String(b.notes ?? "").trim().slice(0, 1000);
        if (!task && !notes) throw new Error("Say what you worked on");
        const status = b.status === "done" || b.status === "blocked" ? b.status : "progress";
        const others = db.workLogs.filter((x) => x.staffId === me.id && x.date === date && x.id !== b.id).reduce((t, x) => t + x.hours, 0);
        if (others + hours > 24) throw new Error("That's more than 24 hours on one day");
        if (b.action === "addLog") {
          db.workLogs.push({ id: uid(), orderId: order.id, staffId: me.id, date, hours, rate: me.rate, task, notes, status, by: "team", createdAt: new Date().toISOString() });
        } else {
          const log = db.workLogs.find((x) => x.id === b.id && x.staffId === me.id && x.by === "team");
          if (!log) throw new Error("Entry not found");
          Object.assign(log, { orderId: order.id, date, hours, task, notes, status });
        }
        return;
      }

      if (s.role === "team" && b.action === "deleteLog") {
        const log = db.workLogs.find((x) => x.id === b.id && x.staffId === me.id && x.by === "team");
        if (!log) throw new Error("Entry not found");
        if (log.date < shiftDay(today(), -BACKDATE_DAYS)) throw new Error("This entry is too old to delete");
        db.workLogs = db.workLogs.filter((x) => x.id !== log.id);
        return;
      }

      // Project manager starts a new project (from a client PO or by hand)
      if (s.role === "manager" && b.action === "createProject") {
        const p = b.project ?? {};
        const service = cut(p.service, 200);
        if (!service) throw new Error("Say what the project is (service)");
        let clientId = cut(p.clientId, 60);
        if (clientId) {
          if (!db.clients.some((c) => c.id === clientId)) throw new Error("Client not found");
        } else {
          const name = cut(p.newClient?.name, 160);
          if (!name) throw new Error("Pick a client or type a new client's name");
          const same = db.clients.find((c) => c.name.toLowerCase() === name.toLowerCase());
          clientId = same?.id ?? uid();
          if (!same) {
            const n = p.newClient ?? {};
            db.clients.push({ id: clientId, name, contact: cut(n.contact, 80), phone: cut(n.phone, 40), email: cut(n.email, 120), gstin: cut(n.gstin, 20).toUpperCase(), city: cut(n.city, 80), address: cut(n.address, 300), creditDays: db.settings.creditDays });
          }
        }
        const fee = Math.max(0, Number(p.fee) || 0);
        const ok = new Set(db.staff.filter((x) => x.active).map((x) => x.id));
        const id = uid();
        db.orders.push({
          id,
          no: db.settings.ordPrefix + pad(db.settings.nextOrd),
          date: isDay(p.date) ? p.date! : today(),
          clientId,
          material: service,
          site: cut(p.site, 200),
          qty: 1,
          rate: fee,
          status: "Pending",
          delivery: isDay(p.target) ? p.target : undefined,
          notes: cut(p.notes, 4000),
          team: [...new Set((p.team ?? []).filter((x) => ok.has(x)))],
        });
        db.settings.nextOrd++;
        created = id;
        return;
      }

      if (s.role === "manager" && b.action === "assign") {
        const order = db.orders.find((o) => o.id === b.orderId);
        if (!order) throw new Error("Order not found");
        const ok = new Set(db.staff.filter((p) => p.active).map((p) => p.id));
        order.team = [...new Set((b.team ?? []).filter((id) => ok.has(id)))];
        return;
      }

      throw new Error("Not allowed");
    });
  } catch (e) {
    return bad((e as Error).message);
  }
  return NextResponse.json({ ...view(await readDb(), s), ...(created ? { created } : {}) });
}
