"use client";

import { useState } from "react";

/*
 * Small SVG charts. Categorical colours are a validated colour-blind-safe set, assigned in a fixed
 * order to the largest slices; anything past the 7th folds into a grey "Others" slice.
 * Three of the colours are light, so every chart also has a labelled legend (never colour alone).
 */
export const SERIES = ["#2a78d6", "#eb6834", "#1baf7a", "#eda100", "#e87ba4", "#008300", "#6250d6"];
export const OTHER = "#a8a7a2";

export interface Slice { label: string; value: number; color?: string; sub?: string }

/** Biggest first, top 7 coloured, the rest folded into "Others". */
export function toSlices(items: { label: string; value: number; sub?: string }[], othersLabel = "Others"): Slice[] {
  const sorted = items.filter((i) => i.value > 0).sort((a, b) => b.value - a.value);
  const top = sorted.slice(0, SERIES.length).map((s, i) => ({ ...s, color: SERIES[i] }));
  const rest = sorted.slice(SERIES.length);
  if (rest.length) top.push({ label: `${othersLabel} (${rest.length})`, value: rest.reduce((t, r) => t + r.value, 0), color: OTHER, sub: rest.map((r) => r.label).join(", ") });
  return top;
}

const fmtH = (n: number) => `${Math.round(n * 10) / 10} h`;

/** Donut with a centre total and a labelled legend (hours and %). Hover a slice or a legend row. */
export function Donut({ slices, centerLabel, unit = fmtH }: { slices: Slice[]; centerLabel: string; unit?: (n: number) => string }) {
  const [hover, setHover] = useState<number | null>(null);
  const total = slices.reduce((t, s) => t + s.value, 0);
  const R = 70, W = 22, C = 2 * Math.PI * R;
  let acc = 0;
  const gap = slices.length > 1 ? 2 : 0; // 2px surface gap between slices
  return (
    <div className="donut-chart">
      <div className="donut-svg">
        <svg viewBox="0 0 180 180" width="180" height="180" role="img" aria-label={`${centerLabel}: ${slices.map((s) => `${s.label} ${unit(s.value)}`).join(", ")}`}>
          <circle cx="90" cy="90" r={R} fill="none" stroke="var(--line-2)" strokeWidth={W} />
          {total > 0 &&
            slices.map((s, i) => {
              const len = (s.value / total) * C;
              const el = (
                <circle
                  key={s.label}
                  cx="90" cy="90" r={R} fill="none"
                  stroke={s.color}
                  strokeWidth={hover === i ? W + 6 : W}
                  strokeDasharray={`${Math.max(0, len - gap)} ${C}`}
                  strokeDashoffset={-acc}
                  transform="rotate(-90 90 90)"
                  opacity={hover === null || hover === i ? 1 : 0.35}
                  onMouseEnter={() => setHover(i)}
                  onMouseLeave={() => setHover(null)}
                  style={{ transition: "opacity .12s, stroke-width .12s", cursor: "default" }}
                />
              );
              acc += len;
              return el;
            })}
        </svg>
        <div className="donut-center">
          {hover !== null ? (
            <>
              <b>{unit(slices[hover].value)}</b>
              <span>{slices[hover].label}</span>
            </>
          ) : (
            <>
              <b>{unit(total)}</b>
              <span>{centerLabel}</span>
            </>
          )}
        </div>
      </div>
      <div className="donut-legend">
        {slices.length === 0 && <div className="muted">Nothing yet</div>}
        {slices.map((s, i) => (
          <div key={s.label} className={"dl-row" + (hover === i ? " on" : "")} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} title={s.sub}>
            <i style={{ background: s.color }} />
            <span className="dl-name">{s.label}</span>
            <span className="dl-val">{unit(s.value)}</span>
            <span className="dl-pct">{total ? Math.round((s.value / total) * 100) : 0}%</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export interface DayBar { date: string; hours: number; people: number; detail?: string }

/** Hours per day: one bar per date, hover for the numbers. Zero days show as a faint stub. */
export function DayBars({ days, color = SERIES[0] }: { days: DayBar[]; color?: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...days.map((d) => d.hours));
  const nice = niceMax(max);
  const label = (d: string, opts: Intl.DateTimeFormatOptions) => new Date(d + "T00:00:00").toLocaleDateString("en-IN", opts);
  const every = Math.ceil(days.length / 8); // at most ~8 date labels
  return (
    <div className="daybars">
      <div className="db-axis">
        <span>{nice} h</span>
        <span>{nice / 2} h</span>
        <span>0</span>
      </div>
      <div className="db-plot" onMouseLeave={() => setHover(null)}>
        <div className="db-grid"><i /><i /><i /></div>
        {days.map((d, i) => (
          <div key={d.date} className={"db-col" + (hover === i ? " on" : "")} onMouseEnter={() => setHover(i)}>
            <span className="db-bar" style={{ height: d.hours ? `${(d.hours / nice) * 100}%` : "2px", background: d.hours ? color : "var(--line)" }} />
            {i % every === 0 && <span className="db-x">{label(d.date, { day: "numeric", month: "short" })}</span>}
            {hover === i && (
              <div className={"db-tip" + (i > days.length * 0.6 ? " left" : "")}>
                <b>{label(d.date, { weekday: "short", day: "numeric", month: "short", year: "numeric" })}</b>
                <span>{fmtH(d.hours)} · {d.people} {d.people === 1 ? "person" : "people"}</span>
                {d.detail && <span className="muted">{d.detail}</span>}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function niceMax(n: number) {
  const steps = [2, 4, 8, 10, 16, 20, 24, 40, 50, 80, 100, 160, 200, 250, 400, 500, 800, 1000];
  return steps.find((s) => s >= n) ?? Math.ceil(n / 500) * 500;
}

/** Vertical bars with a label under each (weekday, week…). Hover for the tip text. */
export function ColumnBars({ items, color = SERIES[0], unit = fmtH, height = 200 }: { items: { label: string; value: number; tip?: string }[]; color?: string; unit?: (n: number) => string; height?: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const nice = niceMax(Math.max(1, ...items.map((i) => i.value)));
  return (
    <div className="daybars" style={{ height }}>
      <div className="db-axis"><span>{unit(nice)}</span><span>{unit(nice / 2)}</span><span>0</span></div>
      <div className="db-plot" onMouseLeave={() => setHover(null)}>
        <div className="db-grid"><i /><i /><i /></div>
        {items.map((it, i) => (
          <div key={it.label + i} className={"db-col" + (hover === i ? " on" : "")} onMouseEnter={() => setHover(i)}>
            <span className="db-bar" style={{ height: it.value ? `${(it.value / nice) * 100}%` : "2px", background: it.value ? color : "var(--line)", width: "min(60%, 34px)" }} />
            <span className="db-x">{it.label}</span>
            {hover === i && (
              <div className={"db-tip" + (i > items.length * 0.6 ? " left" : "")}>
                <b>{it.tip ?? it.label}</b>
                <span>{unit(it.value)}</span>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Horizontal bars, biggest first: one row per item with its value written at the end. */
export function HBars({ rows, unit = fmtH, color = SERIES[0], limit = 10 }: { rows: { label: string; sub?: string; value: number; extra?: string; onClick?: () => void }[]; unit?: (n: number) => string; color?: string; limit?: number }) {
  const [all, setAll] = useState(false);
  const sorted = rows.filter((r) => r.value > 0).sort((a, b) => b.value - a.value);
  const shown = all ? sorted : sorted.slice(0, limit);
  const max = Math.max(1, ...sorted.map((r) => r.value));
  if (!sorted.length) return <div className="muted">Nothing yet</div>;
  return (
    <div className="hbars">
      {shown.map((r) => (
        <div key={r.label} className={"hb-row" + (r.onClick ? " link" : "")} onClick={r.onClick} title={r.sub}>
          <div className="hb-top">
            <span className="hb-label">{r.label}</span>
            <span className="hb-val">{unit(r.value)}{r.extra ? <span className="muted"> · {r.extra}</span> : null}</span>
          </div>
          {r.sub && <div className="hb-sub">{r.sub}</div>}
          <span className="hb-track"><i style={{ width: `${(r.value / max) * 100}%`, background: color }} /></span>
        </div>
      ))}
      {sorted.length > limit && (
        <button className="link hb-more" onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${sorted.length}`}</button>
      )}
    </div>
  );
}
