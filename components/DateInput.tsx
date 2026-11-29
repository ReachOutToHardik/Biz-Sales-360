"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "./icons";
import { fmtDate, today } from "@/lib/calc";

const WD = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
const pad = (n: number) => String(n).padStart(2, "0");
const iso = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;

/**
 * A date box that shows "16 Aug 2025" and opens a small calendar (same look as the range picker).
 * Drop-in for <input type="date">: takes `value` (YYYY-MM-DD) and calls `onChange({ target: { value } })`.
 */
export function DateInput({
  value, onChange, placeholder = "Pick a date", min, max, clearable = true, id,
}: {
  value?: string | number;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  placeholder?: string;
  min?: string;
  max?: string;
  clearable?: boolean;
  id?: string;
}) {
  const v = String(value ?? "");
  const [open, setOpen] = useState(false);
  const start = /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : today();
  const [view, setView] = useState({ y: Number(start.slice(0, 4)), m: Number(start.slice(5, 7)) - 1 });
  const box = useRef<HTMLDivElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  // The calendar floats over everything (so a pop-up form can't cut it off), placed under or above the box
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  useEffect(() => {
    if (!open) return;
    const s = /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : today();
    setView({ y: Number(s.slice(0, 4)), m: Number(s.slice(5, 7)) - 1 });
    const place = () => {
      const r = box.current?.getBoundingClientRect();
      if (!r) return;
      const h = 330, w = 280;
      const below = window.innerHeight - r.bottom > h + 12;
      setPos({ top: below ? r.bottom + 6 : Math.max(8, r.top - h - 6), left: Math.min(r.left, window.innerWidth - w - 8) });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    const close = (e: MouseEvent) => {
      const t = e.target as Node;
      if (box.current?.contains(t) || pop.current?.contains(t)) return;
      setOpen(false);
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", key);
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, v]);

  const set = (d: string) => { onChange({ target: { value: d } } as unknown as React.ChangeEvent<HTMLInputElement>); setOpen(false); };
  const move = (n: number) => setView(({ y, m }) => ({ y: y + Math.floor((m + n) / 12), m: (((m + n) % 12) + 12) % 12 }));
  const first = (new Date(view.y, view.m, 1).getDay() + 6) % 7;
  const count = new Date(view.y, view.m + 1, 0).getDate();
  const cells: (string | null)[] = [...Array(first).fill(null), ...Array.from({ length: count }, (_, i) => iso(view.y, view.m, i + 1))];
  const t = today();

  return (
    <div className="di" ref={box}>
      <button type="button" id={id} className={"di-btn" + (open ? " open" : "") + (v ? "" : " empty")} onClick={() => setOpen(!open)}>
        <Icon name="calendar" size={15} />
        <span>{v ? fmtDate(v) : placeholder}</span>
        {clearable && v && (
          <span className="di-x" role="button" aria-label="Clear date" onClick={(e) => { e.stopPropagation(); set(""); }}>×</span>
        )}
      </button>
      {open && pos && createPortal(
        <div className="di-pop" ref={pop} style={{ position: "fixed", top: pos.top, left: pos.left }}>
          <div className="di-head">
            <button type="button" className="icon-btn" aria-label="Previous month" onClick={() => move(-1)}><Icon name="chevronL" size={15} /></button>
            <b>{new Date(view.y, view.m, 1).toLocaleDateString("en-IN", { month: "long", year: "numeric" })}</b>
            <button type="button" className="icon-btn" aria-label="Next month" onClick={() => move(1)}><Icon name="chevronR" size={15} /></button>
          </div>
          <div className="cal-grid">
            {WD.map((w) => <span key={w} className="cal-wd">{w}</span>)}
            {cells.map((d, i) =>
              d ? (
                <button
                  key={d}
                  type="button"
                  disabled={(!!min && d < min) || (!!max && d > max)}
                  className={"cal-day" + (d === t ? " today" : "") + (d === v ? " start end" : "")}
                  onClick={() => set(d)}
                >
                  {Number(d.slice(8))}
                </button>
              ) : (
                <span key={"e" + i} />
              ),
            )}
          </div>
          <div className="di-foot">
            <button type="button" className="link" onClick={() => set(t)}>Today</button>
            {clearable && v && <button type="button" className="link" onClick={() => set("")}>Clear</button>}
          </div>
        </div>,
        // Inside a pop-up form (<dialog>, which sits on top of the page), the calendar must live in it too
        (box.current?.closest("dialog") as HTMLElement | null) ?? document.body,
      )}
    </div>
  );
}
