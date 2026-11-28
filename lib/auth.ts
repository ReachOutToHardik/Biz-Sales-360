import { createHmac, randomBytes, scrypt as scryptCb, timingSafeEqual } from "crypto";
import { promises as fs } from "fs";
import path from "path";
import { promisify } from "util";
import { sbAdmin, sbPublic, supabaseOn } from "./supabase";

/*
 * Logins.
 * - With Supabase set up: accounts live in Supabase Auth (it stores and checks the passwords).
 *   The admin account is marked app_metadata.role = "admin"; a team account carries its staffId.
 * - Without it: password hashes (scrypt) are kept in data/auth.json on this computer.
 * Either way, once logged in, a cookie signed by this server says who you are.
 */

export const COOKIE = "bs360_session";
const MAX_AGE = 30 * 24 * 3600; // 30 days

export type Role = "admin" | "manager" | "team";
export interface Session { role: Role; staffId?: string; exp: number }
export type Login = { role: "admin" } | { role: "staff"; staffId: string };

// ---------- Local file (no Supabase) ----------
const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;
const AUTH_FILE = path.join(process.cwd(), "data", "auth.json");
interface AuthFile { secret: string; admin?: { email: string; pass: string }; users: Record<string, string> }
let cache: AuthFile | null = null;

async function readAuth(): Promise<AuthFile> {
  if (cache) return cache;
  try {
    cache = JSON.parse(await fs.readFile(AUTH_FILE, "utf8")) as AuthFile;
    cache.users ??= {};
  } catch {
    cache = { secret: randomBytes(32).toString("hex"), users: {} };
    await writeAuth(cache);
  }
  return cache;
}
async function writeAuth(a: AuthFile) {
  cache = a;
  await fs.mkdir(path.dirname(AUTH_FILE), { recursive: true });
  const tmp = AUTH_FILE + ".tmp";
  await fs.writeFile(tmp, JSON.stringify(a, null, 1), "utf8");
  await fs.rename(tmp, AUTH_FILE);
}
async function hashPassword(pw: string) {
  const salt = randomBytes(16);
  return `${salt.toString("hex")}:${(await scrypt(pw, salt, 64)).toString("hex")}`;
}
async function checkPassword(pw: string, stored?: string) {
  if (!stored) return false;
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const key = await scrypt(pw, Buffer.from(salt, "hex"), 64);
  const want = Buffer.from(hash, "hex");
  return want.length === key.length && timingSafeEqual(want, key);
}

// ---------- Supabase Auth + app_users table ----------
// Every login has a row in public.app_users with its role: owner, manager or team.
let ownerKnown = false;
async function findOwner() {
  const { data, error } = await sbAdmin().from("app_users").select("id, email").eq("role", "owner").eq("active", true).limit(1).maybeSingle();
  if (error) throw new Error("Supabase: " + error.message);
  return data as { id: string; email: string } | null;
}
async function upsertAppUser(row: { id: string; email: string; name: string; role: "owner" | "manager" | "team"; staff_id: string | null; active?: boolean }) {
  const { error } = await sbAdmin().from("app_users").upsert({ ...row, active: row.active ?? true, updated_at: new Date().toISOString() });
  if (error) throw new Error("Supabase: " + error.message);
}

// ---------- What the API routes use ----------
export async function needsSetup() {
  if (!supabaseOn) return !(await readAuth()).admin;
  if (ownerKnown) return false;
  ownerKnown = !!(await findOwner());
  return !ownerKnown;
}

export async function adminEmail() {
  if (!supabaseOn) return (await readAuth()).admin?.email ?? "";
  return (await findOwner())?.email ?? "";
}

export async function createAdmin(email: string, password: string) {
  if (!(await needsSetup())) throw new Error("Admin account already exists");
  if (!supabaseOn) return writeAuth({ ...(await readAuth()), admin: { email, pass: await hashPassword(password) } });
  const { data, error } = await sbAdmin().auth.admin.createUser({ email, password, email_confirm: true, app_metadata: { role: "owner" } });
  if (error) throw new Error(error.message);
  await upsertAppUser({ id: data.user.id, email, name: "Owner", role: "owner", staff_id: null });
  ownerKnown = true;
}

/** Check an email + password. `staffByEmail` finds a team member in the app data (local mode). */
export async function verifyLogin(email: string, password: string, staffByEmail: (email: string) => string | undefined): Promise<Login | null> {
  if (!supabaseOn) {
    const auth = await readAuth();
    if (auth.admin?.email === email) return (await checkPassword(password, auth.admin.pass)) ? { role: "admin" } : null;
    const staffId = staffByEmail(email);
    return staffId && (await checkPassword(password, auth.users[staffId])) ? { role: "staff", staffId } : null;
  }
  const { data, error } = await sbPublic().auth.signInWithPassword({ email, password });
  if (error || !data.user) return null;
  const { data: row } = await sbAdmin().from("app_users").select("role, staff_id, active").eq("id", data.user.id).maybeSingle();
  if (!row || !row.active) return null;
  if (row.role === "owner") return { role: "admin" };
  return row.staff_id ? { role: "staff", staffId: row.staff_id } : null;
}

/** Create or update a team member's login. Returns the id to store on the person. */
export async function setStaffLogin(o: { staffId: string; email: string; name: string; access: "team" | "manager"; password?: string; authId?: string }) {
  if (!supabaseOn) {
    const auth = await readAuth();
    if (o.password) await writeAuth({ ...auth, users: { ...auth.users, [o.staffId]: await hashPassword(o.password) } });
    else if (!auth.users[o.staffId]) throw new Error("Set a password for the first login");
    return "local:" + o.staffId;
  }
  const a = sbAdmin().auth.admin;
  if (o.authId && !o.authId.startsWith("local:")) {
    const { error } = await a.updateUserById(o.authId, { email: o.email, email_confirm: true, ...(o.password ? { password: o.password } : {}), app_metadata: { role: o.access, staffId: o.staffId } });
    if (error) throw new Error(error.message);
    await upsertAppUser({ id: o.authId, email: o.email, name: o.name, role: o.access, staff_id: o.staffId });
    return o.authId;
  }
  if (!o.password) throw new Error("Set a password for the first login");
  const { data, error } = await a.createUser({ email: o.email, password: o.password, email_confirm: true, app_metadata: { role: o.access, staffId: o.staffId } });
  if (error) throw new Error(/already/i.test(error.message) ? "That email already has a login" : error.message);
  await upsertAppUser({ id: data.user.id, email: o.email, name: o.name, role: o.access, staff_id: o.staffId });
  return data.user.id;
}

export async function removeStaffLogin(o: { staffId: string; authId?: string }) {
  if (!supabaseOn || !o.authId || o.authId.startsWith("local:")) {
    const auth = await readAuth();
    const users = { ...auth.users };
    delete users[o.staffId];
    return writeAuth({ ...auth, users });
  }
  const { error } = await sbAdmin().auth.admin.deleteUser(o.authId);
  if (error && !/not found/i.test(error.message)) throw new Error(error.message);
}

export async function changeAdminPassword(current: string, next: string) {
  const email = await adminEmail();
  if (!(await verifyLogin(email, current, () => undefined))) throw new Error("Current password is wrong");
  if (!supabaseOn) {
    const auth = await readAuth();
    return writeAuth({ ...auth, admin: { email, pass: await hashPassword(next) } });
  }
  const u = await findOwner();
  const { error } = await sbAdmin().auth.admin.updateUserById(u!.id, { password: next });
  if (error) throw new Error(error.message);
}

// ---------- Session cookie ----------
async function secret() {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  if (supabaseOn) throw new Error("SESSION_SECRET is missing in .env.local");
  return (await readAuth()).secret;
}
const b64 = (s: string) => Buffer.from(s).toString("base64url");

export async function signSession(s: Omit<Session, "exp">) {
  const body = b64(JSON.stringify({ ...s, exp: Math.floor(Date.now() / 1000) + MAX_AGE }));
  return `${body}.${createHmac("sha256", await secret()).update(body).digest("base64url")}`;
}
export async function readSession(token?: string): Promise<Session | null> {
  if (!token || !token.includes(".")) return null;
  const [body, sig] = token.split(".");
  const want = createHmac("sha256", await secret()).update(body).digest("base64url");
  if (sig.length !== want.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(want))) return null;
  try {
    const s = JSON.parse(Buffer.from(body, "base64url").toString()) as Session;
    return s.exp > Date.now() / 1000 ? s : null;
  } catch {
    return null;
  }
}
export async function sessionFrom(req: Request) {
  const cookie = req.headers.get("cookie") ?? "";
  const m = cookie.split(/;\s*/).find((c) => c.startsWith(COOKIE + "="));
  return readSession(m ? decodeURIComponent(m.slice(COOKIE.length + 1)) : undefined);
}
/** Cookie header. Marked Secure when the request came over https (hosted online). */
export function cookieHeader(req: Request, token: string, maxAge = MAX_AGE) {
  const https = req.url.startsWith("https:") || req.headers.get("x-forwarded-proto") === "https";
  return `${COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${https ? "; Secure" : ""}`;
}

/** A team member's session is only valid while they're active, have a login and the same access. */
export function staffAllowed(p: { active: boolean; access?: string; authId?: string; email?: string } | undefined, role: Role) {
  return !!p && p.active && !!p.authId && !!p.email && (p.access ?? "team") === role;
}
