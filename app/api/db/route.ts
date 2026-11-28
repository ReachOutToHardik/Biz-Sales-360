import { NextResponse } from "next/server";
import { sessionFrom } from "@/lib/auth";
import { isStale, readDb, writeDb } from "@/lib/store";
import type { Db } from "@/lib/types";

export const dynamic = "force-dynamic";

// The full data (money, salaries) is for the admin only. Team and managers use /api/portal.
async function admin(req: Request) {
  return (await sessionFrom(req))?.role === "admin";
}

export async function GET(req: Request) {
  if (!(await admin(req))) return NextResponse.json({ error: "Please log in" }, { status: 401 });
  return NextResponse.json(await readDb());
}

export async function PUT(req: Request) {
  if (!(await admin(req))) return NextResponse.json({ error: "Please log in" }, { status: 401 });
  let body: Db;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (!body || !Array.isArray(body.clients) || !Array.isArray(body.invoices)) {
    return NextResponse.json({ error: "Not a Biz Sales 360 database" }, { status: 400 });
  }
  try {
    // A restore from backup replaces everything, whatever version it was saved at
    const force = new URL(req.url).searchParams.get("force") === "1";
    const rev = await writeDb(body, force ? undefined : body.rev ?? 0);
    return NextResponse.json({ ok: true, rev });
  } catch (e) {
    if (isStale(e)) return NextResponse.json({ error: "stale", db: await readDb() }, { status: 409 });
    throw e;
  }
}
