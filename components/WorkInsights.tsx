"use client";

import { useState } from "react";
import { ColumnBars, DayBars, Donut, HBars, SERIES, toSlices, type DayBar } from "./Charts";
import { daysBetween, previousRange, type Range } from "./DateRange";
import { Badge } from "./ui";
import { fmtDate, shiftDay, weekStart } from "@/lib/calc";
import { REPORT_STATUS } from "@/lib/types";

export interface InsightLog { id: string; orderId: string; staffId: string; date: string; hours: number; task?: string; notes?: string; status?: "done" | "progress" | "blocked"; createdAt?: string; cost?: number }
export interface InsightOrder { id: string; no: string; material: string; client: string; status: string; team?: string[] }

const h = (n: number) => `${(Math.round(n * 10) / 10).toLocaleString("en-IN")} h`;
const taskOf = (w: InsightLog) => w.task?.trim() || "Not specified";
const sum = (l: InsightLog[], f: (w: InsightLog) => number = (w) => w.hours) => l.reduce((s, w) => s + f(w), 0);
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** Change vs the previous period of the same length, as a small coloured chip. */
export function Delta({ now, before }: { now: number; before: number }) {
  if (!before && !now) return <span className="delta flat">no change</span>;
  if (!before) return <span className="delta up">new</span>;
  const pct = Math.round(((now - before) / before) * 100);
  return <span className={"delta " + (pct > 0 ? "up" : pct < 0 ? "down" : "flat")}>{pct > 0 ? "▲" : pct < 0 ? "▼" : ""} {Math.abs(pct)}%</span>;
}

/**
 * Hours analytics for any set of work reports: KPIs with change vs the previous period, hours over time,
 * share by project / work type / person, weekday pattern, leaderboard, status and blocked items.
 * Pass `money` (and `cost` on each log) to also show labour cost — owner only.
 */
export function WorkInsights({
  logs, orders, staff, range, onOpen, money,
}: {
  logs: InsightLog[];
  orders: InsightOrder[];
  staff: { id: string; name: string; role?: string }[];
  range: Range;
  onOpen?: (orderId: string) => void;
  money?: (n: number) => string;
}) {
  const [by, setBy] = useState<"project" | "task" | "person">("project");
  const name = (id: string) => staff.find((p) => p.id === id)?.name ?? "Former member";
  const order = (id: string) => orders.find((o) => o.id === id);
  const inRange = (r: Range) => logs.filter((w) => w.date >= r.from && w.date <= r.to);
  const cur = inRange(range);
  const prev = inRange(previousRange(range));

  const hours = sum(cur), hoursPrev = sum(prev);
  const people = new Set(cur.map((w) => w.staffId)).size;
  const peoplePrev = new Set(prev.map((w) => w.staffId)).size;
  const projects = new Set(cur.map((w) => w.orderId)).size;
  const projectsPrev = new Set(prev.map((w) => w.orderId)).size;
  const personDays = new Set(cur.map((w) => w.staffId + w.date)).size;
  const perDay = personDays ? hours / personDays : 0;
  const cost = sum(cur, (w) => w.cost ?? 0), costPrev = sum(prev, (w) => w.cost ?? 0);

  // Hours over time: a bar per day for short ranges, per week for long ones
  const span = daysBetween(range.from, range.to) + 1;
  const daily = span <= 62;
  const days: DayBar[] = [];
  if (daily) {
    for (let d = range.from; d <= range.to; d = shiftDay(d, 1)) {
      const list = cur.filter((w) => w.date === d);
      const top = Object.entries(list.reduce((m, w) => ({ ...m, [w.staffId]: (m[w.staffId] ?? 0) + w.hours }), {} as Record<string, number>))
        .sort((a, b) => b[1] - a[1]).slice(0, 3).map(([id, x]) => `${name(id).split(" ")[0]} ${x}h`).join(", ");
      days.push({ date: d, hours: sum(list), people: new Set(list.map((w) => w.staffId)).size, detail: top });
    }
  }
  const weeks: { label: string; value: number; tip: string }[] = [];
  if (!daily) {
    for (let w = weekStart(range.from); w <= range.to; w = shiftDay(w, 7)) {
      const end = shiftDay(w, 6);
      const v = sum(cur.filter((x) => x.date >= w && x.date <= end));
      weeks.push({ label: new Date(w + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short" }), value: v, tip: `Week of ${fmtDate(w)}` });
    }
  }
  const weekday = WEEKDAYS.map((label, i) => {
    const list = cur.filter((w) => (new Date(w.date + "T00:00:00").getDay() + 6) % 7 === i);
    const dates = new Set(list.map((w) => w.date)).size;
    return { label, value: sum(list), tip: `${label} · ${dates} day${dates === 1 ? "" : "s"} worked` };
  });

  // Shares
  const group = (key: (w: InsightLog) => string, label: (k: string) => string, f?: (w: InsightLog) => number) =>
    [...new Set(cur.map(key))].map((k) => ({ label: label(k), value: sum(cur.filter((w) => key(w) === k), f) }));
  const byProject = toSlices(group((w) => w.orderId, (id) => { const o = order(id); return o ? `${o.no.split("/").pop()} · ${o.material}` : "Deleted project"; }));
  const byTask = toSlices(group(taskOf, (t) => t));
  const byPerson = toSlices(group((w) => w.staffId, name));
  const shares = { project: byProject, task: byTask, person: byPerson }[by];

  // Projects table and leaderboard
  const projRows = [...new Set(cur.map((w) => w.orderId))].map((id) => {
    const list = cur.filter((w) => w.orderId === id);
    const o = order(id);
    const ppl = new Set(list.map((w) => w.staffId)).size;
    return {
      label: o ? `${o.no} · ${o.material}` : "Deleted project",
      sub: `${o?.client ?? ""} · ${ppl} ${ppl === 1 ? "person" : "people"} · ${list.length} reports`,
      value: sum(list),
      extra: money ? money(sum(list, (w) => w.cost ?? 0)) : undefined,
      onClick: onOpen && o ? () => onOpen(id) : undefined,
    };
  });
  const board = staff
    .map((p) => {
      const mine = cur.filter((w) => w.staffId === p.id);
      return { p, hours: sum(mine), projects: new Set(mine.map((w) => w.orderId)).size, days: new Set(mine.map((w) => w.date)).size, cost: sum(mine, (w) => w.cost ?? 0) };
    })
    .sort((a, b) => b.hours - a.hours || a.p.name.localeCompare(b.p.name));
  const maxB = Math.max(1, ...board.map((x) => x.hours));

  const statusN = (s: string) => cur.filter((w) => (w.status ?? "none") === s).length;
  const statuses = [
    { key: "done", label: REPORT_STATUS.done, cls: "st-done" },
    { key: "progress", label: REPORT_STATUS.progress, cls: "st-progress" },
    { key: "blocked", label: REPORT_STATUS.blocked, cls: "st-blocked" },
    { key: "none", label: "No status", cls: "st-none" },
  ].map((s) => ({ ...s, n: statusN(s.key) }));
  const maxS = Math.max(1, ...statuses.map((s) => s.n));
  const blocked = cur.filter((w) => w.status === "blocked").sort((a, b) => b.date.localeCompare(a.date));

  return (
    <>
      <div className={"wi-kpis" + (money ? " six" : "")}>
        <div className="wi-kpi"><span className="k">Hours logged</span><span className="v">{h(hours)}</span><span className="s"><Delta now={hours} before={hoursPrev} /> vs previous {span} days</span></div>
        {money && <div className="wi-kpi"><span className="k">Labour cost</span><span className="v">{money(cost)}</span><span className="s"><Delta now={cost} before={costPrev} /> · {hours ? money(cost / hours) : "—"}/h avg</span></div>}
        <div className="wi-kpi"><span className="k">Reports filed</span><span className="v">{cur.length.toLocaleString("en-IN")}</span><span className="s"><Delta now={cur.length} before={prev.length} /> vs previous</span></div>
        <div className="wi-kpi"><span className="k">People active</span><span className="v">{people}<small> of {staff.length}</small></span><span className="s"><Delta now={people} before={peoplePrev} /> vs previous</span></div>
        <div className="wi-kpi"><span className="k">Projects worked on</span><span className="v">{projects}</span><span className="s"><Delta now={projects} before={projectsPrev} /> vs previous</span></div>
        <div className="wi-kpi"><span className="k">Avg per person-day</span><span className="v">{h(perDay)}</span><span className="s">{personDays} person-days worked</span></div>
      </div>

      <section className="panel chart-panel">
        <h3>Hours over time <small>{daily ? "per day" : "per week"} · hover a bar</small></h3>
        <div className="pad">{cur.length ? (daily ? <DayBars days={days} /> : <ColumnBars items={weeks} height={230} />) : <div className="empty">No hours logged in this range</div>}</div>
      </section>

      <div className="wi-grid">
        <section className="panel chart-panel">
          <h3>
            Where the hours went
            <span className="seg">
              {(["project", "task", "person"] as const).map((k) => (
                <button key={k} className={by === k ? "on" : ""} onClick={() => setBy(k)}>{k === "project" ? "Project" : k === "task" ? "Work type" : "Person"}</button>
              ))}
            </span>
          </h3>
          <div className="pad"><Donut slices={shares} centerLabel="hours" /></div>
        </section>
        <section className="panel chart-panel">
          <h3>Busiest weekdays <small>total hours</small></h3>
          <div className="pad"><ColumnBars items={weekday} color={SERIES[2]} height={230} /></div>
        </section>
      </div>

      <div className="wi-grid wide">
        <section className="panel chart-panel">
          <h3>Time by project <small>{onOpen ? "click to open" : "hours in this range"}</small></h3>
          <div className="pad"><HBars rows={projRows} limit={8} /></div>
        </section>
        <section className="panel pm-board">
          <h3>Leaderboard <small>hours in this range</small></h3>
          <div className="list">
            {board.map(({ p, hours: hh, projects: np, days: nd, cost: c }, i) => (
              <div key={p.id} className={"li lb-row" + (hh === 0 ? " idle" : "")}>
                <span className={"lb-rank r" + (hh > 0 && i < 3 ? i + 1 : "")}>{i + 1}</span>
                <span className="li-main">
                  <span className="li-title">{p.name}</span>
                  <span className="li-sub">{hh ? `${np} project${np === 1 ? "" : "s"} · ${nd} days${money ? ` · ${money(c)}` : ""}` : "No reports in this range"}</span>
                  <span className="pm-bar"><i style={{ width: `${(hh / maxB) * 100}%` }} /></span>
                </span>
                <b className="li-amt">{h(hh)}</b>
              </div>
            ))}
          </div>
        </section>
      </div>

      <div className="wi-grid">
        <section className="panel chart-panel">
          <h3>Status of reports <small>{cur.length} reports</small></h3>
          <div className="pad status-bars">
            {statuses.map((s) => (
              <div key={s.key} className="sb-row">
                <span className="sb-label">{s.label}</span>
                <span className="sb-track"><i className={s.cls} style={{ width: `${(s.n / maxS) * 100}%` }} /></span>
                <b>{s.n}</b>
              </div>
            ))}
          </div>
        </section>
        <section className="panel">
          <h3>Blocked <small>needs attention</small></h3>
          <div className="list">
            {blocked.length === 0 && <div className="empty">Nothing blocked in this range</div>}
            {blocked.slice(0, 6).map((w) => {
              const o = order(w.orderId);
              return (
                <button key={w.id} className="li pm-row" onClick={() => onOpen?.(w.orderId)}>
                  <span className="li-main">
                    <span className="li-title">{name(w.staffId)} · {o?.no}</span>
                    <span className="li-sub">{w.task ? `${w.task}: ` : ""}{w.notes || "—"}</span>
                  </span>
                  <span className="muted">{fmtDate(w.date)}</span>
                  {o && <Badge s={o.status} />}
                </button>
              );
            })}
          </div>
        </section>
      </div>
    </>
  );
}
