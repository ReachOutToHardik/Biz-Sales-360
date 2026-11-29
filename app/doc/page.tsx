"use client";

import { useEffect, useRef, useState } from "react";
import { LogoLoader } from "@/components/BootScreen";
import { Icon } from "@/components/icons";

/*
 * Opens a project document inside the app, so the browser bar shows our own address, not the storage one.
 * Only works when logged in as the owner or project manager (the server checks). The file itself is fetched
 * with a short-lived link that never appears in the address bar.
 */
export default function DocViewer() {
  const [state, setState] = useState<{ name: string; url?: string; blob?: Blob; kind: "pdf" | "image" | "other"; error?: string }>({ name: "", kind: "other" });
  const [pages, setPages] = useState(0);
  const holder = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const path = q.get("path") ?? "";
    const name = (path.split("/").pop() ?? "document").replace(/^\d{13}-/, "");
    document.title = `${name} · Biz Sales 360`;
    const kind = /\.pdf$/i.test(name) ? "pdf" : /\.(png|jpe?g|gif|webp)$/i.test(name) ? "image" : "other";
    fetch("/api/docs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "open", path }) })
      .then(async (r) => {
        if (r.status === 401) return window.location.replace("/login");
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || "Could not open the file");
        // Fetch the file once, in the background; only a private blob: address is used on the page
        const blob = await (await fetch(j.url)).blob();
        setState({ name, kind, blob, url: URL.createObjectURL(blob) });
      })
      .catch((e) => setState({ name, kind, error: (e as Error).message }));
  }, []);

  // PDFs are drawn page by page with pdf.js (works in every browser, no storage link anywhere)
  useEffect(() => {
    if (state.kind !== "pdf" || !state.blob || !holder.current) return;
    let cancelled = false;
    (async () => {
      const pdfjs = await import("pdfjs-dist");
      pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
      const doc = await pdfjs.getDocument({ data: new Uint8Array(await state.blob!.arrayBuffer()) }).promise;
      setPages(doc.numPages);
      const box = holder.current!;
      box.innerHTML = "";
      const width = Math.min(1000, box.clientWidth - 32);
      for (let p = 1; p <= doc.numPages && !cancelled; p++) {
        const page = await doc.getPage(p);
        const base = page.getViewport({ scale: 1 });
        const ratio = window.devicePixelRatio || 1;
        const vp = page.getViewport({ scale: (width / base.width) * ratio });
        const canvas = document.createElement("canvas");
        canvas.width = vp.width;
        canvas.height = vp.height;
        canvas.style.width = `${vp.width / ratio}px`;
        canvas.className = "docv-page";
        box.appendChild(canvas);
        await page.render({ canvas, canvasContext: canvas.getContext("2d")!, viewport: vp }).promise;
      }
    })().catch(() => setState((s) => ({ ...s, kind: "other" })));
    return () => { cancelled = true; };
  }, [state.kind, state.blob]);

  // Save the file under its own name
  const download = () => {
    if (!state.url) return;
    setBusy(true);
    const a = document.createElement("a");
    a.href = state.url;
    a.download = state.name;
    a.click();
    setTimeout(() => setBusy(false), 600);
  };

  return (
    <div className="docv">
      <header className="docv-bar">
        <img src="/mining360-mark.png" alt="" className="docv-mark" />
        <b className="docv-name" title={state.name}>{state.name || "Document"}{pages > 0 && <small> · {pages} page{pages === 1 ? "" : "s"}</small>}</b>
        <span className="docv-actions">
          <button className="btn ghost" disabled={!state.url || busy} onClick={download}><Icon name="download" size={16} /> {busy ? "Saving…" : "Download"}</button>
          <button className="btn ghost" onClick={() => (window.history.length > 1 ? window.history.back() : window.close())}>Close</button>
        </span>
      </header>
      <main className="docv-body">
        {state.error ? (
          <div className="docv-msg"><b>Couldn&apos;t open this file</b><span>{state.error}</span></div>
        ) : !state.url ? (
          <div className="docv-loading"><LogoLoader size={84} /><span>Opening {state.name || "document"}…</span></div>
        ) : state.kind === "pdf" ? (
          <div className="docv-pages" ref={holder} aria-label={`${state.name}, ${pages} pages`} />
        ) : state.kind === "image" ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={state.url} alt={state.name} className="docv-img" />
        ) : (
          <div className="docv-msg"><b>{state.name}</b><span>This file type can&apos;t be shown here.</span><button className="btn" onClick={download}><Icon name="download" size={16} /> Download</button></div>
        )}
      </main>
    </div>
  );
}
