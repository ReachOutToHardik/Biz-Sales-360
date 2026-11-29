"use client";

import { useEffect, useState } from "react";
import { Icon } from "./icons";
import type { PortalData, PortalLog } from "./Portal";
import { ColumnBars, Donut, DayBars, SERIES, toSlices, type DayBar } from "./Charts";
import { DateRange, presetRange, type Range } from "./DateRange";
import { WorkInsights } from "./WorkInsights";
import { ProjectDocs } from "./ProjectDocs";
import { Badge, Empty, FilterBar, FilterSelect, usePaged } from "./ui";
import { fmtDate, shiftDay, today, weekStart } from "@/lib/calc";
import { REPORT_STATUS } from "@/lib/types";
import { PageSkeleton } from "./Skeleton";

const isActive = (s: string) => s !== "Completed" && s !== "Cancelled";
const h = (n: number) => `${Math.round(n * 10) / 10} h`;

/** Project manager's overview: a date range, alerts that need action, then the hours analytics. */
export function PmDashboard({ data, onOpen }: { data: PortalData; onOpen: (orderId: string) => void }) {
  const [range, setRange] = useState<Range>(() => presetRange("month"));
  const [project, setProject] = useState("");
  const { orders, logs } = data;
  const staff = data.staff ?? [];
  const totals = data.totals ?? {};

  const live = orders.filter((o) => o.status !== "Cancelled");
  const running = live.filter((o) => isActive(o.status));
  const completed = live.filter((o) => o.status === "Completed");
  const notStarted = running.filter((o) => !totals[o.id]);
  const noTeam = running.filter((o) => !o.team?.length);
  const allHours = Object.values(totals).reduce((s, t) => s + t.hours, 0);
  const shownLogs = project ? logs.filter((w) => w.orderId === project) : logs;

  return (
    <>
      <div className="dash-bar">
        <div className="dash-filters">
          <DateRange value={range} onChange={setRange} />
          <FilterSelect label="Project" value={project} onChange={setProject} options={[["", "All projects"], ...live.map((o) => [o.id, `${o.no} · ${o.material}`] as [string, string])]} />
        </div>
        <div className="dash-facts">
          <span><b>{orders.length}</b> projects</span>
          <span><b>{running.length}</b> running</span>
          <span><b>{completed.length}</b> completed</span>
          <span><b>{h(allHours)}</b> all time</span>
        </div>
      </div>

      {(notStarted.length > 0 || noTeam.length > 0) && (
        <div className="alert-strip">
          <Icon name="alert" size={16} />
          {noTeam.length > 0 && (
            <span>
              <b>{noTeam.length}</b> running {noTeam.length === 1 ? "project has" : "projects have"} nobody assigned:{" "}
              {noTeam.slice(0, 3).map((o, i) => <button key={o.id} className="link" onClick={() => onOpen(o.id)}>{i ? ", " : ""}{o.no}</button>)}
            </span>
          )}
          {notStarted.length > 0 && (
            <span>
              <b>{notStarted.length}</b> not started (no hours yet):{" "}
              {notStarted.slice(0, 3).map((o, i) => <button key={o.id} className="link" onClick={() => onOpen(o.id)}>{i ? ", " : ""}{o.no}</button>)}
            </span>
          )}
        </div>
      )}

      <WorkInsights logs={shownLogs} orders={live} staff={staff} range={range} onOpen={onOpen} />
    </>
  );
}

/** One project, made easy to read: totals, hours per day, who did the work, what kind of work, and every report. */
export function PmProject({ data, orderId, onBack, onAssign }: { data: PortalData; orderId: string; onBack: () => void; onAssign: () => void }) {
  const [logs, setLogs] = useState<PortalLog[] | null>(null);
  const [q, setQ] = useState("");
  const [person, setPerson] = useState("");
  const [status, setStatus] = useState("");
  const [task, setTask] = useState("");
  const o = data.orders.find((x) => x.id === orderId);
  const staff = data.staff ?? [];
  const name = (id: string) => staff.find((p) => p.id === id)?.name ?? "Former member";
  const taskOf = (w: PortalLog) => w.task?.trim() || "Not specified";

  useEffect(() => {
    fetch(`/api/portal?order=${encodeURIComponent(orderId)}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => setLogs(d.logs ?? []))
      .catch(() => setLogs([]));
  }, [orderId, data]);

  const all = logs ?? [];
  const ql = q.toLowerCase();
  const shown = all
    .filter((w) => (!person || w.staffId === person) && (!status || (w.status ?? "none") === status) && (!task || taskOf(w) === task))
    .filter((w) => !ql || [name(w.staffId), w.task ?? "", w.notes ?? ""].some((v) => v.toLowerCase().includes(ql)))
    .sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || "").localeCompare(a.createdAt || ""));
  const { rows, pager } = usePaged(shown, [q, person, status, task], 50);

  if (!o) return <div className="empty">Project not found. <button className="link" onClick={onBack}>Back</button></div>;
  if (!logs) return <PageSkeleton kind="detail" />;

  const sum = (list: PortalLog[]) => list.reduce((s, w) => s + w.hours, 0);
  const total = sum(all);
  const dates = [...new Set(all.map((w) => w.date))].sort();
  const thisWeek = sum(all.filter((w) => w.date >= weekStart(today())));
  const people = [...new Set(all.map((w) => w.staffId))];

  // Who did the work / what kind of work
  const byPerson = toSlices(people.map((id) => ({ label: name(id), value: sum(all.filter((w) => w.staffId === id)) })));
  const tasks = [...new Set(all.map(taskOf))];
  const byTask = toSlices(tasks.map((t) => ({ label: t, value: sum(all.filter((w) => taskOf(w) === t)) })));

  // Hours per day: up to 45 days ending at today (or at the last report if it's older)
  const last = dates[dates.length - 1] ?? today();
  const end = last >= shiftDay(today(), -45) ? today() : last;
  const start = dates.length ? (dates[0] > shiftDay(end, -44) ? dates[0] : shiftDay(end, -44)) : shiftDay(end, -13);
  const days: DayBar[] = [];
  for (let d = start; d <= end; d = shiftDay(d, 1)) {
    const list = all.filter((w) => w.date === d);
    const top = Object.entries(list.reduce((m, w) => ({ ...m, [w.staffId]: (m[w.staffId] ?? 0) + w.hours }), {} as Record<string, number>))
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([id, h]) => `${name(id).split(" ")[0]} ${h}h`)
      .join(", ");
    days.push({ date: d, hours: sum(list), people: new Set(list.map((w) => w.staffId)).size, detail: top });
  }
  const busiest = days.reduce((m, d) => (d.hours > m.hours ? d : m), days[0] ?? { date: "", hours: 0, people: 0 });

  // Status of reports
  const statuses = [
    { key: "done", label: REPORT_STATUS.done, n: all.filter((w) => w.status === "done").length, cls: "st-done" },
    { key: "progress", label: REPORT_STATUS.progress, n: all.filter((w) => w.status === "progress").length, cls: "st-progress" },
    { key: "blocked", label: REPORT_STATUS.blocked, n: all.filter((w) => w.status === "blocked").length, cls: "st-blocked" },
    { key: "none", label: "No status", n: all.filter((w) => !w.status).length, cls: "st-none" },
  ];
  const maxStatus = Math.max(1, ...statuses.map((s) => s.n));
  const time = (iso?: string) => (iso ? new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }) : "—");

  return (
    <>
      <div className="crumbs">
        <button className="link" onClick={onBack}>Dashboard</button>
        <span>›</span>
        <span>{o.no}</span>
      </div>
      <div className="top">
        <div style={{ minWidth: 0 }}>
          <h2 className="with-pill">{o.no} · {o.material} <Badge s={o.status} /></h2>
          <p>{o.client}{o.site ? ` · ${o.site}` : ""}</p>
        </div>
        <button className="btn ghost" onClick={onAssign}><Icon name="clients" size={16} /> Assign team ({o.team?.length ?? 0})</button>
      </div>

      <div className="pm-kpis">
        <div className="pm-kpi"><span className="k">Total hours</span><span className="v">{h(total)}</span><span className="s">on this project, all time</span></div>
        <div className="pm-kpi"><span className="k">This week</span><span className="v">{h(thisWeek)}</span><span className="s">since {fmtDate(weekStart(today()))}</span></div>
        <div className="pm-kpi"><span className="k">Days worked</span><span className="v">{dates.length}</span><span className="s">{dates.length ? `${fmtDate(dates[0])} – ${fmtDate(last)}` : "not started"}</span></div>
        <div className="pm-kpi"><span className="k">People</span><span className="v">{people.length}</span><span className="s">{o.team?.length ?? 0} assigned now</span></div>
        <div className="pm-kpi"><span className="k">Reports</span><span className="v">{all.length}</span><span className="s">{busiest?.hours ? `busiest day ${fmtDate(busiest.date)}` : "none yet"}</span></div>
      </div>

      <div className="wi-grid wide">
        <section className="panel chart-panel">
          <h3>Hours per day <small>hover a bar for details</small></h3>
          <div className="pad">{all.length ? <DayBars days={days} /> : <div className="empty">No hours logged yet</div>}</div>
        </section>
        <section className="panel chart-panel">
          <h3>Busiest weekdays <small>all time</small></h3>
          <div className="pad">
            <ColumnBars
              color={SERIES[2]}
              height={230}
              items={["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((label, i) => ({ label, value: sum(all.filter((w) => (new Date(w.date + "T00:00:00").getDay() + 6) % 7 === i)) }))}
            />
          </div>
        </section>
      </div>

      <div className="pm-grid three">
        <section className="panel chart-panel">
          <h3>Who did the work <small>share of hours</small></h3>
          <div className="pad"><Donut slices={byPerson} centerLabel="total" /></div>
        </section>
        <section className="panel chart-panel">
          <h3>Type of work <small>by hours</small></h3>
          <div className="pad"><Donut slices={byTask} centerLabel="total" /></div>
        </section>
        <section className="panel chart-panel">
          <h3>Status of reports</h3>
          <div className="pad status-bars">
            {statuses.map((s) => (
              <button key={s.key} className={"sb-row" + (status === s.key ? " on" : "")} onClick={() => setStatus(status === s.key ? "" : s.key)} title="Show these in the table">
                <span className="sb-label">{s.label}</span>
                <span className="sb-track"><i className={s.cls} style={{ width: `${(s.n / maxStatus) * 100}%` }} /></span>
                <b>{s.n}</b>
              </button>
            ))}
            <span className="muted" style={{ fontSize: 12 }}>Click a status to filter the work log below.</span>
          </div>
        </section>
      </div>

      <h3 className="mw-h">Documents</h3>
      <ProjectDocs orderId={orderId} />

      <h3 className="mw-h">All reports</h3>
      <div className="panel">
        <FilterBar q={q} onQ={setQ} placeholder="Search person, task, details" count={shown.length} noun="entries">
          <FilterSelect label="Person" value={person} onChange={setPerson} options={[["", "Everyone"], ...people.map((id) => [id, name(id)] as [string, string])]} />
          <FilterSelect label="Type of work" value={task} onChange={setTask} options={[["", "All work types"], ...tasks.map((t) => [t, t] as [string, string])]} />
          <FilterSelect label="Status" value={status} onChange={setStatus} options={[["", "Any status"], ["done", "Done"], ["progress", "In progress"], ["blocked", "Blocked"], ["none", "No status"]]} />
        </FilterBar>
        <div className="tablewrap">
          <table className="log-table">
            <thead>
              <tr><th>Date</th><th>Logged at</th><th>Person</th><th>Type of work</th><th>What they did</th><th>Status</th><th className="num">Hours</th></tr>
            </thead>
            <tbody>
              {shown.length === 0 && <Empty cols={7}>No entries match</Empty>}
              {rows.map((w, i) => {
                const newDay = i === 0 || rows[i - 1].date !== w.date;
                return (
                  <tr key={w.id} className={newDay && i > 0 ? "day-start" : ""}>
                    <td>{newDay ? <b>{fmtDate(w.date)}</b> : <span className="muted">″</span>}{newDay && <div className="muted">{new Date(w.date + "T00:00:00").toLocaleDateString("en-IN", { weekday: "short" })}</div>}</td>
                    <td className="muted">{time(w.createdAt)}</td>
                    <td><b>{name(w.staffId)}</b></td>
                    <td>{taskOf(w)}</td>
                    <td className="wrap"><span className="log-notes">{w.notes || "—"}</span></td>
                    <td>{w.status ? <span className={`rep-status rs-${w.status}`}>{REPORT_STATUS[w.status]}</span> : <span className="muted">—</span>}</td>
                    <td className="num"><b>{h(w.hours)}</b></td>
                  </tr>
                );
              })}
            </tbody>
            {shown.length > 0 && (
              <tfoot>
                <tr className="total"><td colSpan={6}>Total of {shown.length} entries</td><td className="num">{h(sum(shown))}</td></tr>
              </tfoot>
            )}
          </table>
        </div>
        {pager}
      </div>
    </>
  );
}
