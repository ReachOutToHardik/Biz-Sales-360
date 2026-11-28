"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "./icons";
import { fmtDate, shiftDay, today, weekStart } from "@/lib/calc";

export interface Range { key: string; from: string; to: string }

/** Ready-made ranges, like any analytics tool. */
export const PRESETS: { key: string; label: string; get: () => [string, string] }[] = [
  { key: "today", label: "Today", get: () => [today(), today()] },
  { key: "yesterday", label: "Yesterday", get: () => [shiftDay(today(), -1), shiftDay(today(), -1)] },
  { key: "week", label: "This week", get: () => [weekStart(today()), today()] },
  { key: "lastweek", label: "Last week", get: () => [shiftDay(weekStart(today()), -7), shiftDay(weekStart(today()), -1)] },
  { key: "7", label: "Last 7 days", get: () => [shiftDay(today(), -6), today()] },
  { key: "month", label: "This month", get: () => [today().slice(0, 8) + "01", today()] },
  { key: "lastmonth", label: "Last month", get: () => { const first = today().slice(0, 8) + "01"; const end = shiftDay(first, -1); return [end.slice(0, 8) + "01", end]; } },
  { key: "30", label: "Last 30 days", get: () => [shiftDay(today(), -29), today()] },
  { key: "90", label: "Last 90 days", get: () => [shiftDay(today(), -89), today()] },
  { key: "fy", label: "This financial year", get: () => { const t = today(); const y = Number(t.slice(0, 4)) - (Number(t.slice(5, 7)) < 4 ? 1 : 0); return [`${y}-04-01`, t]; } },
  { key: "lastfy", label: "Last financial year", get: () => { const t = today(); const y = Number(t.slice(0, 4)) - (Number(t.slice(5, 7)) < 4 ? 1 : 0); return [`${y - 1}-04-01`, `${y}-03-31`]; } },
  { key: "all", label: "All time", get: () => ["2000-01-01", today()] },
];

export function presetRange(key: string): Range {
  const p = PRESETS.find((x) => x.key === key) ?? PRESETS[5];
  const [from, to] = p.get();
  return { key: p.key, from, to };
}

export function rangeLabel(r: Range) {
  const p = PRESETS.find((x) => x.key === r.key);
  return p ? p.label : "Custom range";
}

/** The same number of days just before this range, to compare against. */
export function previousRange(r: Range): Range {
  const days = daysBetween(r.from, r.to) + 1;
  const to = shiftDay(r.from, -1);
  return { key: "prev", from: shiftDay(to, -(days - 1)), to };
}

export function daysBetween(a: string, b: string) {
  return Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86400000);
}

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;
const WD = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
const monthName = (y: number, m: number) => new Date(y, m, 1).toLocaleDateString("en-IN", { month: "long", year: "numeric" });

function Month({ y, m, from, to, hover, onPick, onHover }: { y: number; m: number; from: string; to: string; hover: string; onPick: (d: string) => void; onHover: (d: string) => void }) {
  const first = (new Date(y, m, 1).getDay() + 6) % 7; // Monday first
  const count = new Date(y, m + 1, 0).getDate();
  const t = today();
  const end = to || (from && hover > from ? hover : "");
  const cells: (string | null)[] = [...Array(first).fill(null), ...Array.from({ length: count }, (_, i) => iso(y, m, i + 1))];
  return (
    <div className="cal-month">
      <div className="cal-grid">
        {WD.map((w) => <span key={w} className="cal-wd">{w}</span>)}
        {cells.map((d, i) =>
          d ? (
            <button
              key={d}
              type="button"
              disabled={d > t}
              className={[
                "cal-day",
                d === t ? "today" : "",
                d === from ? "start" : "",
                d === end ? "end" : "",
                from && end && d > from && d < end ? "mid" : "",
              ].join(" ")}
              onClick={() => onPick(d)}
              onMouseEnter={() => onHover(d)}
            >
              {Number(d.slice(8))}
            </button>
          ) : (
            <span key={"e" + i} />
          ),
        )}
      </div>
    </div>
  );
}

/** Date range picker: presets on the left, two months to click a start and an end. */
export function DateRange({ value, onChange, align = "left" }: { value: Range; onChange: (r: Range) => void; align?: "left" | "right" }) {
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState(value.from);
  const [to, setTo] = useState(value.to);
  const [hover, setHover] = useState("");
  const [view, setView] = useState(() => { const d = new Date(value.to + "T00:00:00"); return { y: d.getFullYear(), m: d.getMonth() - 1 }; });
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    setFrom(value.from);
    setTo(value.to);
    const d = new Date(value.to + "T00:00:00");
    setView({ y: d.getFullYear(), m: d.getMonth() - 1 });
    const close = (e: MouseEvent) => box.current && !box.current.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", key); };
  }, [open, value.from, value.to]);

  const norm = (y: number, m: number) => ({ y: y + Math.floor(m / 12), m: ((m % 12) + 12) % 12 });
  const a = norm(view.y, view.m);
  const b = norm(view.y, view.m + 1);
  const pick = (d: string) => {
    if (!from || to) { setFrom(d); setTo(""); }
    else if (d < from) { setFrom(d); }
    else setTo(d);
  };
  const apply = () => { if (from) { onChange({ key: "custom", from, to: to || from }); setOpen(false); } };
  const preset = (k: string) => { onChange(presetRange(k)); setOpen(false); };

  return (
    <div className="dr" ref={box}>
      <button type="button" className={"dr-btn" + (open ? " open" : "")} onClick={() => setOpen(!open)}>
        <Icon name="calendar" size={16} />
        <span className="dr-name">{rangeLabel(value)}</span>
        {value.key !== "all" && <span className="dr-dates">{fmtDate(value.from)}{value.to !== value.from ? ` – ${fmtDate(value.to)}` : ""}</span>}
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M6 9l6 6 6-6" /></svg>
      </button>
      {open && (
        <div className={"dr-pop " + align}>
          <div className="dr-presets">
            {PRESETS.map((p) => (
              <button key={p.key} type="button" className={value.key === p.key ? "on" : ""} onClick={() => preset(p.key)}>{p.label}</button>
            ))}
          </div>
          <div className="dr-cal">
            <div className="cal-head">
              <button type="button" className="icon-btn" aria-label="Previous month" onClick={() => setView({ y: view.y, m: view.m - 1 })}><Icon name="chevronL" size={16} /></button>
              <b>{monthName(a.y, a.m)}</b>
              <b className="cal-second">{monthName(b.y, b.m)}</b>
              <button type="button" className="icon-btn" aria-label="Next month" onClick={() => setView({ y: view.y, m: view.m + 1 })}><Icon name="chevronR" size={16} /></button>
            </div>
            <div className="cal-months" onMouseLeave={() => setHover("")}>
              <Month y={a.y} m={a.m} from={from} to={to} hover={hover} onPick={pick} onHover={setHover} />
              <div className="cal-second"><Month y={b.y} m={b.m} from={from} to={to} hover={hover} onPick={pick} onHover={setHover} /></div>
            </div>
            <div className="cal-foot">
              <span className="muted">{from ? `${fmtDate(from)} – ${to ? fmtDate(to) : "pick an end date"}` : "Pick a start date"}</span>
              <span style={{ display: "flex", gap: 8 }}>
                <button type="button" className="btn sm ghost" onClick={() => setOpen(false)}>Cancel</button>
                <button type="button" className="btn sm" disabled={!from} onClick={apply}>Apply</button>
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
