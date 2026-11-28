"use client";

import { useEffect, useRef, useState } from "react";
import { Modal } from "./ui";

/* In-app replacements for alert / confirm / prompt. Call toast() or ask() from anywhere;
   <Notifier /> (mounted once in the layout) renders them. */

type ToastKind = "success" | "error" | "info";
interface Toast { id: number; msg: string; kind: ToastKind }
interface Ask {
  title: string;
  message?: React.ReactNode;
  confirmText?: string;
  danger?: boolean;
  /** User must type this word before the confirm button enables. */
  typeToConfirm?: string;
  resolve: (ok: boolean) => void;
}

let pushToast: (t: Toast) => void = () => {};
let pushAsk: (a: Ask) => void = () => {};
let nextId = 1;

export function toast(msg: string, kind: ToastKind = "success") {
  pushToast({ id: nextId++, msg, kind });
}

export function ask(opts: Omit<Ask, "resolve">): Promise<boolean> {
  return new Promise((resolve) => pushAsk({ ...opts, resolve }));
}

const ICON: Record<ToastKind, string> = { success: "✓", error: "!", info: "i" };

export function Notifier() {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [current, setCurrent] = useState<Ask | null>(null);
  const [typed, setTyped] = useState("");
  const layer = useRef<HTMLDivElement>(null);

  useEffect(() => {
    pushToast = (t) => {
      setToasts((p) => [...p, t]);
      setTimeout(() => setToasts((p) => p.filter((x) => x.id !== t.id)), 3500);
    };
    pushAsk = (a) => {
      setTyped("");
      setCurrent(a);
    };
  }, []);

  // The toast layer is a popover so it sits above any open modal dialog.
  useEffect(() => {
    const el = layer.current;
    if (!el?.showPopover) return;
    if (el.matches(":popover-open")) el.hidePopover();
    if (toasts.length) el.showPopover();
  }, [toasts]);

  const done = (ok: boolean) => {
    current?.resolve(ok);
    setCurrent(null);
  };
  const blocked = !!current?.typeToConfirm && typed !== current.typeToConfirm;

  return (
    <>
      <div ref={layer} popover="manual" className="toasts">
        {toasts.map((t) => (
          <div key={t.id} className={`toast t-${t.kind}`}>
            <span className="ti">{ICON[t.kind]}</span>
            <span>{t.msg}</span>
          </div>
        ))}
      </div>
      {current && (
        <Modal
          title={current.title}
          onClose={() => done(false)}
          small
          footer={
            <>
              <button className="btn ghost" onClick={() => done(false)}>Cancel</button>
              <button className={current.danger ? "btn btn-danger" : "btn"} disabled={blocked} onClick={() => done(true)} autoFocus={!current.typeToConfirm}>
                {current.confirmText || "OK"}
              </button>
            </>
          }
        >
          {current.message && <div className="ask-msg">{current.message}</div>}
          {current.typeToConfirm && (
            <div className="f" style={{ marginTop: 14 }}>
              <label>Type <b>{current.typeToConfirm}</b> to confirm</label>
              <input autoFocus value={typed} onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => e.key === "Enter" && !blocked && done(true)} />
            </div>
          )}
        </Modal>
      )}
    </>
  );
}
