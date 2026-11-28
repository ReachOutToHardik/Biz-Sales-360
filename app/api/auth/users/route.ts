import { NextResponse } from "next/server";
import { adminEmail, removeStaffLogin, sessionFrom, setStaffLogin } from "@/lib/auth";
import { mutateDb, readDb } from "@/lib/store";

export const dynamic = "force-dynamic";

const err = (error: string, status = 400) => NextResponse.json({ error }, { status });
const isAdmin = async (req: Request) => (await sessionFrom(req))?.role === "admin";

/** Give a person a login, change their access, or reset their password. */
export async function POST(req: Request) {
  if (!(await isAdmin(req))) return err("Not allowed", 403);
  const b = (await req.json().catch(() => ({}))) as { staffId?: string; email?: string; access?: string; password?: string };
  const email = String(b.email ?? "").trim().toLowerCase();
  const access = b.access === "manager" ? "manager" : "team";
  try {
    const db = await readDb();
    const person = db.staff.find((p) => p.id === b.staffId);
    if (!person) return err("Person not found", 404);
    if (!/^\S+@\S+\.\S+$/.test(email)) return err("Enter a valid email");
    if (email === (await adminEmail()) || db.staff.some((p) => p.id !== person.id && (p.email ?? "").toLowerCase() === email))
      return err("That email is already used by someone else");
    if (b.password && b.password.length < 6) return err("Password must be at least 6 characters");
    const authId = await setStaffLogin({ staffId: person.id, email, name: person.name, access, password: b.password || undefined, authId: person.authId });
    const rev = await mutateDb((d) => {
      const p = d.staff.find((x) => x.id === person.id)!;
      Object.assign(p, { email, access, authId });
      return d.rev;
    });
    return NextResponse.json({ ok: true, rev });
  } catch (e) {
    return err((e as Error).message);
  }
}

/** Remove a person's login. Their work history stays. */
export async function DELETE(req: Request) {
  if (!(await isAdmin(req))) return err("Not allowed", 403);
  const { staffId } = (await req.json().catch(() => ({}))) as { staffId?: string };
  try {
    const db = await readDb();
    const person = db.staff.find((p) => p.id === staffId);
    if (!person) return err("Person not found", 404);
    await removeStaffLogin({ staffId: person.id, authId: person.authId });
    await mutateDb((d) => {
      const p = d.staff.find((x) => x.id === person.id);
      if (p) {
        delete p.authId;
        delete p.email;
      }
    });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return err((e as Error).message);
  }
}
