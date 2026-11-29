"use client";

import { useRef, useState } from "react";
import { LogoLoader } from "./BootScreen";
import { Icon } from "./icons";
import { parseDocument, type Extracted } from "@/lib/docparse";

/**
 * "Import from PO / document": pick or drop a PDF (or a photo), the app reads it in the browser for
 * free and hands back what it found. The file itself is kept so it can be saved with the project.
 */
export function ImportDoc({ us, onRead, compact }: { us: { name: string; gstin?: string; phone?: string; email?: string }; onRead: (x: Extracted, file: File) => void; compact?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState("");
  const [result, setResult] = useState<{ x: Extracted; file: File; ocr: boolean } | null>(null);
  const [err, setErr] = useState("");
  const [over, setOver] = useState(false);

  const read = async (file?: File) => {
    if (!file) return;
    setErr("");
    setResult(null);
    if (!/pdf|image\//i.test(file.type) && !/\.pdf$/i.test(file.name)) return setErr("Please choose a PDF or a photo (JPG / PNG).");
    try {
      const { readDocument } = await import("@/lib/docread");
      const r = await readDocument(file, setStep);
      const x = parseDocument(r.text, file.name, us);
      setResult({ x, file, ocr: r.ocr });
      onRead(x, file);
    } catch (e) {
      console.error(e);
      setErr("Couldn't read this file. You can still fill the details by hand; the file will be saved with the project.");
    } finally {
      setStep("");
    }
  };

  return (
    <div
      className={"imp" + (over ? " over" : "") + (compact ? " compact" : "")}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); read(e.dataTransfer.files?.[0]); }}
    >
      <input ref={input} type="file" accept="application/pdf,image/*" hidden onChange={(e) => { read(e.target.files?.[0]); e.target.value = ""; }} />
      {step ? (
        <div className="imp-row"><LogoLoader size={44} /> <span>{step}</span></div>
      ) : result ? (
        <div className="imp-row">
          <span className="imp-ico ok"><Icon name="check" size={16} /></span>
          <span className="imp-main">
            <b>{result.file.name}</b>
            {(result.x.client.name || result.x.ref || result.x.fee > 0) && (
              <span className="imp-facts">
                {result.x.client.name && <span>{[result.x.client.name, result.x.client.unit].filter(Boolean).join(" – ")}</span>}
                {result.x.ref && <span>{result.x.docType || "PO"} <b>{result.x.ref}</b>{result.x.refDate && ` · ${result.x.refDate.split("-").reverse().join(".")}`}</span>}
                {result.x.fee > 0 && <span>₹{result.x.fee.toLocaleString("en-IN")}{result.x.gst ? ` + ${result.x.gst}% GST` : ""}</span>}
                {result.x.stages.length > 0 && <span>{result.x.stages.map((s) => s.pct + "%").join(" / ")} payment</span>}
              </span>
            )}
            <small>
              {result.x.found.length ? <>Filled in: {result.x.found.join(", ")}.</> : "Couldn't find details in it."}
              {result.ocr ? " Read from a scan, so please check the details." : " Please check before saving."} It will be saved with the project.
            </small>
          </span>
          <button type="button" className="btn sm ghost" onClick={() => input.current?.click()}>Change file</button>
        </div>
      ) : (
        <button type="button" className="imp-pick" onClick={() => input.current?.click()}>
          <span className="imp-ico"><Icon name="upload" size={18} /></span>
          <span className="imp-main">
            <b>Import from PO / work order</b>
            <small>Drop a PDF or photo here, or click to choose. We fill in the details for you, free, and keep the file with the project.</small>
          </span>
        </button>
      )}
      {err && <div className="imp-err">{err}</div>}
    </div>
  );
}
