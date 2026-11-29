"use client";

import { createClient } from "@supabase/supabase-js";

/** Upload a document into a project's folder (straight to Supabase, using a one-time link from our server). */
export async function uploadDoc(orderId: string, file: File) {
  const r = await fetch("/api/docs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "upload", orderId, name: file.name, size: file.size }) });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error || "Upload failed");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("Supabase is not set up");
  const sb = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await sb.storage.from("project-docs").uploadToSignedUrl(j.path, j.token, file, { contentType: file.type || "application/octet-stream" });
  if (error) throw new Error(error.message);
  return j.path as string;
}

/** Opens the document in our own viewer page (the storage address never shows in the browser bar). */
export async function openDoc(path: string) {
  window.open(`/doc?path=${encodeURIComponent(path)}`, "_blank", "noopener");
}

export async function deleteDoc(path: string) {
  const r = await fetch("/api/docs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "delete", path }) });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error || "Could not delete");
}

export interface DocFile { path: string; name: string; size: number; type: string; at: string }
export async function listDocs(orderId: string): Promise<{ files: DocFile[]; canDelete: boolean; off?: boolean }> {
  const r = await fetch(`/api/docs?order=${encodeURIComponent(orderId)}`, { cache: "no-store" });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error || "Could not load documents");
  return j;
}
