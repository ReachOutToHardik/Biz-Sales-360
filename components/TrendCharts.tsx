"use client";

import { useState } from "react";

/** Tiny line for a KPI card: the shape of the last few months. */
export function Sparkline({ values, color = "#0f766e" }: { values: number[]; color?: string }) {
  if (values.length < 2) return <svg className="spark" />;
  const max = Math.max(...values), min = Math.min(0, ...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * 100},${28 - ((v - min) / span) * 26}`);
  return (
    <svg className="spark" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden>
      <polygon points={`0,30 ${pts.join(" ")} 100,30`} fill={color} opacity={0.1} />
      <polyline points={pts.join(" ")} fill="none" stroke={color} strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

export interface Series { name: string; color: string; values: number[]; kind: "bar" | "line" | "area" }

const niceStep = (max: number) => {
  const raw = max / 4;
  const p = 10 ** Math.floor(Math.log10(raw || 1));
  const n = raw / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
};

/**
 * Bars and lines over time on one axis, with gridlines, a legend and a hover readout for each
 * period showing every series. `fmt` formats axis and tooltip values.
 */
export function TrendChart({ labels, series, fmt, height = 260 }: { labels: { label: string; full: string }[]; series: Series[]; fmt: (n: number) => string; height?: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const n = labels.length;
  const max = Math.max(1, ...series.flatMap((s) => s.values));
  const step = niceStep(max);
  const top = Math.ceil(max / step) * step;
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step).reverse();
  const W = 1000, H = 300;
  const x = (i: number) => ((i + 0.5) / n) * W;
  const y = (v: number) => H - (v / top) * H;
  const bars = series.filter((s) => s.kind === "bar");
  const bw = Math.min(56, (W / n) * 0.62) / Math.max(1, bars.length);

  return (
    <div className="trend">
      <div className="trend-legend">
        {series.map((s) => (
          <span key={s.name}><i className={s.kind} style={{ background: s.color }} />{s.name}</span>
        ))}
      </div>
      <div className="trend-body" style={{ height }}>
        <div className="trend-y">{ticks.map((t) => <span key={t}>{fmt(t)}</span>)}</div>
        <div className="trend-plot" onMouseLeave={() => setHover(null)}>
          <div className="trend-grid">{ticks.map((t) => <i key={t} />)}</div>
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="trend-svg" aria-hidden>
            {bars.map((s, bi) =>
              s.values.map((v, i) => (
                <rect key={s.name + i} x={x(i) - (bw * bars.length) / 2 + bi * bw + 1} y={y(v)} width={bw - 2} height={Math.max(0, H - y(v))} rx={3} fill={s.color} opacity={hover === null || hover === i ? 1 : 0.45} />
              )),
            )}
            {series.filter((s) => s.kind !== "bar").map((s) => {
              const pts = s.values.map((v, i) => `${x(i)},${y(v)}`).join(" ");
              return (
                <g key={s.name}>
                  {s.kind === "area" && <polygon points={`${x(0)},${H} ${pts} ${x(n - 1)},${H}`} fill={s.color} opacity={0.12} />}
                  <polyline points={pts} fill="none" stroke={s.color} strokeWidth={2.5} vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
                </g>
              );
            })}
          </svg>
          {/* dots for the lines (HTML so they stay round) */}
          {series.filter((s) => s.kind !== "bar").map((s) =>
            s.values.map((v, i) => (
              <span key={s.name + i} className={"trend-dot" + (hover === i ? " on" : "")} style={{ left: `${((i + 0.5) / n) * 100}%`, top: `${(1 - v / top) * 100}%`, borderColor: s.color }} />
            )),
          )}
          <div className="trend-hit">
            {labels.map((l, i) => (
              <div key={i} className={"trend-col" + (hover === i ? " on" : "")} onMouseEnter={() => setHover(i)}>
                {hover === i && (
                  <div className={"trend-tip" + (i > n / 2 ? " left" : "")}>
                    <b>{l.full}</b>
                    {series.map((s) => (
                      <span key={s.name}><i style={{ background: s.color }} />{s.name}<em>{fmt(s.values[i])}</em></span>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="trend-x" style={{ paddingLeft: 58 }}>
        {labels.map((l, i) => <span key={i} style={{ visibility: n > 14 && i % Math.ceil(n / 12) ? "hidden" : "visible" }}>{l.label}</span>)}
      </div>
    </div>
  );
}

/** Ring split into parts with a big number in the middle. */
export function Ring({ parts, center, sub, size = 150 }: { parts: { label: string; value: number; color: string }[]; center: string; sub: string; size?: number }) {
  const total = parts.reduce((s, p) => s + p.value, 0);
  const R = 60, C = 2 * Math.PI * R;
  let acc = 0;
  return (
    <div className="ring" style={{ width: size, height: size }}>
      <svg viewBox="0 0 160 160" width={size} height={size} aria-hidden>
        <circle cx="80" cy="80" r={R} fill="none" stroke="var(--line-2)" strokeWidth="18" />
        {total > 0 && parts.filter((p) => p.value > 0).map((p) => {
          const len = (p.value / total) * C;
          const el = <circle key={p.label} cx="80" cy="80" r={R} fill="none" stroke={p.color} strokeWidth="18" strokeDasharray={`${Math.max(0, len - 2)} ${C}`} strokeDashoffset={-acc} transform="rotate(-90 80 80)" />;
          acc += len;
          return el;
        })}
      </svg>
      <div className="ring-c"><b>{center}</b><span>{sub}</span></div>
    </div>
  );
}
