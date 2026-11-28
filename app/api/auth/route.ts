import { NextResponse } from "next/server";
import { adminEmail, changeAdminPassword, cookieHeader, createAdmin, needsSetup, sessionFrom, signSession, staffAllowed, verifyLogin } from "@/lib/auth";
import { readDb, storage } from "@/lib/store";

export const dynamic = "force-dynamic";

const home = { admin: "/", manager: "/pm", team: "/team" } as const;
const err = (error: string, status = 400) => NextResponse.json({ error }, { status });

/** Who is logged in (or that the first admin account still has to be created). */
export async function GET(req: Request) {
  try {
    if (await needsSetup()) return NextResponse.json({ needsSetup: true, storage });
    const s = await sessionFrom(req);
    if (!s) return NextResponse.json({ role: null });
    if (s.role === "admin") return NextResponse.json({ role: "admin", name: "Owner", email: await adminEmail(), home: "/", storage });
    const db = await readDb();
    const p = db.staff.find((x) => x.id === s.staffId);
    if (!staffAllowed(p, s.role)) return NextResponse.json({ role: null });
    return NextResponse.json({ role: s.role, name: p!.name, staffId: p!.id, home: home[s.role], company: db.settings.company });
  } catch (e) {
    return err((e as Error).message, 500);
  }
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { action?: string; email?: string; password?: string; current?: string };
  const email = String(body.email ?? "").trim().toLowerCase();
  const password = String(body.password ?? "");
  try {
    if (body.action === "logout") return NextResponse.json({ ok: true }, { headers: { "Set-Cookie": cookieHeader(req, "", 0) } });

    if (body.action === "setup") {
      if (!(await needsSetup())) return err("Admin account already exists");
      if (!/^\S+@\S+\.\S+$/.test(email)) return err("Enter a valid email");
      if (password.length < 8) return err("Password must be at least 8 characters");
      await createAdmin(email, password);
      return NextResponse.json({ ok: true, home: "/" }, { headers: { "Set-Cookie": cookieHeader(req, await signSession({ role: "admin" })) } });
    }

    if (body.action === "password") {
      if ((await sessionFrom(req))?.role !== "admin") return err("Not allowed", 403);
      if (password.length < 8) return err("New password must be at least 8 characters");
      await changeAdminPassword(String(body.current ?? ""), password);
      return NextResponse.json({ ok: true });
    }

    // Log in
    const fail = async () => {
      await new Promise((r) => setTimeout(r, 600)); // slow down guessing
      return err("Wrong email or password", 401);
    };
    if (!email || !password) return fail();
    const db = await readDb();
    const login = await verifyLogin(email, password, (e) => db.staff.find((p) => p.active && (p.email ?? "").toLowerCase() === e)?.id);
    if (!login) return fail();
    if (login.role === "admin") {
      return NextResponse.json({ ok: true, home: "/" }, { headers: { "Set-Cookie": cookieHeader(req, await signSession({ role: "admin" })) } });
    }
    const p = db.staff.find((x) => x.id === login.staffId);
    const role = p?.access === "manager" ? "manager" : "team";
    if (!staffAllowed(p, role)) return err("This login is switched off. Ask your office.", 403);
    return NextResponse.json({ ok: true, home: home[role] }, { headers: { "Set-Cookie": cookieHeader(req, await signSession({ role, staffId: p!.id })) } });
  } catch (e) {
    return err((e as Error).message, 500);
  }
}
