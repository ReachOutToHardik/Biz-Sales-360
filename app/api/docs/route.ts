import { NextResponse } from "next/server";
import { sessionFrom, staffAllowed } from "@/lib/auth";
import { readDb } from "@/lib/store";
import { sbAdmin, supabaseOn } from "@/lib/supabase";

export const dynamic = "force-dynamic";

/*
 * Project documents (client POs, work orders, reports…) kept in a private Supabase Storage bucket,
 * one folder per project: projects/<projectId>/<time>-<file name>.
 * Files go straight from the browser to Supabase with a one-time upload link (so big scans don't
 * pass through this server), and are opened with short-lived signed links.
 * The owner and the project manager can upload and open; only the owner can delete.
 */
const BUCKET = "project-docs";
const MAX_MB = 50;

async function who(req: Request) {
  const s = await sessionFrom(req);
  if (!s) return null;
  if (s.role === "admin") return "owner" as const;
  if (s.role !== "manager" || !s.staffId) return null;
  const db = await readDb();
  return staffAllowed(db.staff.find((p) => p.id === s.staffId), "manager") ? ("manager" as const) : null;
}

let bucketReady = false;
async function bucket() {
  const st = sbAdmin().storage;
  if (!bucketReady) {
    const { data } = await st.getBucket(BUCKET);
    if (!data) {
      const { error } = await st.createBucket(BUCKET, { public: false, fileSizeLimit: `${MAX_MB}MB` });
      if (error && !/exists/i.test(error.message)) throw new Error(error.message);
    }
    bucketReady = true;
  }
  return st.from(BUCKET);
}

const safeName = (n: string) => n.replace(/[^\w.\- ()]+/g, "_").replace(/\s+/g, " ").trim().slice(0, 120) || "document";
const folderOf = (orderId: string) => `projects/${orderId.replace(/[^\w-]/g, "")}`;

export async function GET(req: Request) {
  const role = await who(req);
  if (!role) return NextResponse.json({ error: "Please log in" }, { status: 401 });
  if (!supabaseOn) return NextResponse.json({ files: [], off: true });
  const orderId = new URL(req.url).searchParams.get("order") ?? "";
  if (!orderId) return NextResponse.json({ error: "Which project?" }, { status: 400 });
  try {
    const b = await bucket();
    const { data, error } = await b.list(folderOf(orderId), { limit: 200, sortBy: { column: "created_at", order: "desc" } });
    if (error) throw new Error(error.message);
    const files = (data ?? [])
      .filter((f) => f.id)
      .map((f) => ({ path: `${folderOf(orderId)}/${f.name}`, name: f.name.replace(/^\d{13}-/, ""), size: Number(f.metadata?.size ?? 0), type: String(f.metadata?.mimetype ?? ""), at: f.created_at }));
    return NextResponse.json({ files, canDelete: role === "owner" });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}

type Body = { action?: string; orderId?: string; name?: string; size?: number; path?: string };

export async function POST(req: Request) {
  const role = await who(req);
  if (!role) return NextResponse.json({ error: "Please log in" }, { status: 401 });
  if (!supabaseOn) return NextResponse.json({ error: "Documents need Supabase (online storage). Set it up in .env.local." }, { status: 400 });
  const b = (await req.json().catch(() => ({}))) as Body;
  try {
    const store = await bucket();
    if (b.action === "upload") {
      if (!b.orderId) throw new Error("Which project?");
      if ((b.size ?? 0) > MAX_MB * 1024 * 1024) throw new Error(`Files up to ${MAX_MB} MB`);
      const db = await readDb();
      if (!db.orders.some((o) => o.id === b.orderId)) throw new Error("Project not found");
      const path = `${folderOf(b.orderId)}/${Date.now()}-${safeName(b.name ?? "")}`;
      const { data, error } = await store.createSignedUploadUrl(path);
      if (error) throw new Error(error.message);
      return NextResponse.json({ path: data.path, token: data.token });
    }
    const path = String(b.path ?? "");
    if (!/^projects\/[\w-]+\/[^/]+$/.test(path)) throw new Error("Unknown file");
    if (b.action === "open") {
      const { data, error } = await store.createSignedUrl(path, 120); // 2 minutes: only long enough to load it
      if (error) throw new Error(error.message);
      return NextResponse.json({ url: data.signedUrl });
    }
    if (b.action === "delete") {
      if (role !== "owner") throw new Error("Only the owner can delete documents");
      const { error } = await store.remove([path]);
      if (error) throw new Error(error.message);
      return NextResponse.json({ ok: true });
    }
    throw new Error("Not allowed");
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
