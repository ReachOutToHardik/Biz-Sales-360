"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "./icons";
import { ask, toast } from "./Notify";
import { deleteDoc, listDocs, openDoc, uploadDoc, type DocFile } from "@/lib/docstore";
import { fmtDate } from "@/lib/calc";

const size = (b: number) => (b > 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const kind = (f: DocFile) => (/pdf/i.test(f.type) || /\.pdf$/i.test(f.name) ? "PDF" : /image/i.test(f.type) ? "IMG" : /sheet|excel|xls/i.test(f.type + f.name) ? "XLS" : /word|doc/i.test(f.type + f.name) ? "DOC" : "FILE");

/** Files kept with a project (client PO, work order, reports, approvals…), stored in Supabase. */
export function ProjectDocs({ orderId, onCount }: { orderId: string; onCount?: (n: number) => void }) {
  const [files, setFiles] = useState<DocFile[] | null>(null);
  const [canDelete, setCanDelete] = useState(false);
  const [off, setOff] = useState(false);
  const [busy, setBusy] = useState("");
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try {
      const r = await listDocs(orderId);
      setFiles(r.files);
      setCanDelete(r.canDelete);
      setOff(!!r.off);
      onCount?.(r.files.length);
    } catch (e) {
      setFiles([]);
      toast((e as Error).message, "error");
    }
  }, [orderId, onCount]);
  useEffect(() => { load(); }, [load]);

  const upload = async (list: FileList | File[] | null) => {
    const all = [...(list ?? [])];
    if (!all.length) return;
    for (let i = 0; i < all.length; i++) {
      setBusy(`Uploading ${all[i].name}${all.length > 1 ? ` (${i + 1} of ${all.length})` : ""}…`);
      try { await uploadDoc(orderId, all[i]); } catch (e) { toast(`${all[i].name}: ${(e as Error).message}`, "error"); }
    }
    setBusy("");
    toast(all.length === 1 ? "Document saved" : `${all.length} documents saved`);
    load();
  };
  const remove = async (f: DocFile) => {
    if (!(await ask({ title: `Delete ${f.name}?`, message: "It will be removed from this project for everyone. This can't be undone.", confirmText: "Delete", danger: true }))) return;
    try { await deleteDoc(f.path); toast("Document deleted"); load(); } catch (e) { toast((e as Error).message, "error"); }
  };

  if (off) return <div className="panel"><div className="empty">Documents are saved online in Supabase. They aren&apos;t available on this local copy.</div></div>;

  return (
    <div className="panel docs" onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); upload(e.dataTransfer.files); }}>
      <div className="docs-head">
        <span className="muted">{files ? `${files.length} document${files.length === 1 ? "" : "s"}` : "Loading…"} · PO, work order, reports, approvals, drawings</span>
        <input ref={input} type="file" multiple hidden onChange={(e) => { upload(e.target.files); e.target.value = ""; }} />
        <button className="btn sm" disabled={!!busy} onClick={() => input.current?.click()}><Icon name="upload" size={15} /> Upload</button>
      </div>
      {busy && <div className="docs-busy"><span className="spin" /> {busy}</div>}
      <div className={"docs-list" + (over ? " over" : "")}>
        {files && files.length === 0 && !busy && (
          <button className="docs-empty" onClick={() => input.current?.click()}>
            <Icon name="upload" size={20} />
            <b>No documents yet</b>
            <span>Drop files here or click to upload the client PO, work order or reports.</span>
          </button>
        )}
        {files?.map((f) => (
          <div key={f.path} className="doc-row">
            <span className={"doc-ico " + kind(f).toLowerCase()}>{kind(f)}</span>
            <button className="doc-main" onClick={() => openDoc(f.path).catch((e) => toast(e.message, "error"))}>
              <b>{f.name}</b>
              <small>{size(f.size)} · added {fmtDate(f.at?.slice(0, 10))}</small>
            </button>
            <button className="btn sm ghost" onClick={() => openDoc(f.path).catch((e) => toast(e.message, "error"))}>Open</button>
            {canDelete && <button className="icon-btn danger" title="Delete" onClick={() => remove(f)}><Icon name="trash" size={15} /></button>}
          </div>
        ))}
      </div>
    </div>
  );
}
