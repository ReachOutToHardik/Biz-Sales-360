"use client";

import { useEffect, useRef, useState } from "react";
import { useDb } from "./DbProvider";
import { Icon } from "./icons";
import { toast } from "./Notify";
import type { ExportSpec } from "@/lib/pdf";

/**
 * One "Export" button for any list. `build` returns exactly what is on screen right now
 * (after search, filters and dates), and the person picks PDF or Excel.
 */
export function ExportMenu<T>({ build, disabled }: { build: () => ExportSpec<T>; disabled?: boolean }) {
  const { db } = useDb();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => box.current && !box.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const run = async (kind: "pdf" | "xlsx") => {
    setOpen(false);
    const spec = build();
    if (!spec.rows.length) return toast("Nothing to export with these filters", "error");
    setBusy(true);
    try {
      if (kind === "pdf") await (await import("@/lib/pdf")).tablePdf(db, spec);
      else await (await import("@/lib/excel")).tableExcel(db, spec);
      toast(`${kind === "pdf" ? "PDF" : "Excel file"} downloaded · ${spec.rows.length} rows`);
    } catch (e) {
      console.error(e);
      toast("Could not create the file. Please try again.", "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="xmenu" ref={box}>
      <button className="btn ghost" disabled={disabled || busy} onClick={() => setOpen(!open)}>
        <Icon name="download" size={16} /> {busy ? "Preparing…" : "Export"}
      </button>
      {open && (
        <div className="xmenu-pop">
          <button onClick={() => run("pdf")}><span className="xm-ico pdf">PDF</span><span><b>PDF</b><small>With logo, ready to print or send</small></span></button>
          <button onClick={() => run("xlsx")}><span className="xm-ico xls">XLS</span><span><b>Excel</b><small>Real numbers and dates, filters on</small></span></button>
          <div className="xm-note">Exports what you see now: same search, filters and dates.</div>
        </div>
      )}
    </div>
  );
}
