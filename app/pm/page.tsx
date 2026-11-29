"use client";

import { useState } from "react";
import AuthGate from "@/components/AuthGate";
import { Icon } from "@/components/icons";
import { PmDashboard, PmProject } from "@/components/PmDashboard";
import { NewProjectPm } from "@/components/NewProjectPm";
import { PortalShell, usePortal, type PortalData, type PortalOrder } from "@/components/Portal";
import { Badge, Empty, FilterBar, FilterSelect, Modal } from "@/components/ui";
import { fmtDate, shiftDay, today, weekStart } from "@/lib/calc";
import { REPORT_STATUS } from "@/lib/types";
import { PageSkeleton } from "@/components/Skeleton";

type Tab = "dashboard" | "orders" | "people" | "reports";
const isActive = (s: string) => s !== "Completed" && s !== "Cancelled";

export default function PmScreen() {
  return <AuthGate role="manager">{() => <Pm />}</AuthGate>;
}

function Pm() {
  const { data, send } = usePortal();
  const [tab, setTab] = useState<Tab>("dashboard");
  const [project, setProject] = useState("");
  const [q, setQ] = useState("");
  const [show, setShow] = useState("all");
  const [person, setPerson] = useState("");
  const [period, setPeriod] = useState("7");
  const [assigning, setAssigning] = useState<PortalOrder | null>(null);
  const [creating, setCreating] = useState(false);

  if (!data) return <div className="portal-boot"><PageSkeleton kind="portal" /></div>;
  const { me, orders, logs, settings } = data;
  const staff = data.staff ?? [];
  const day = today();
  const wk = weekStart(day);
  const name = (id: string) => staff.find((p) => p.id === id)?.name ?? "—";
  const order = (id: string) => orders.find((o) => o.id === id);
  const hours = (f: (w: PortalData["logs"][number]) => boolean) => logs.filter(f).reduce((s, w) => s + w.hours, 0);

  const active = orders.filter((o) => isActive(o.status));
  const reportedToday = staff.filter((p) => logs.some((w) => w.staffId === p.id && w.date === day));
  const ql = q.toLowerCase();

  // ---- Orders ----
  const orderRows = orders
    .filter((o) => (show === "active" ? isActive(o.status) : show === "unstaffed" ? isActive(o.status) && !o.team?.length : true))
    .filter((o) => !person || o.team?.includes(person))
    .filter((o) => !ql || [o.no, o.material, o.client, o.site ?? ""].some((v) => v.toLowerCase().includes(ql)))
    .sort((a, b) => Number(!!a.team?.length) - Number(!!b.team?.length) || (b.date ?? "").localeCompare(a.date ?? ""));

  // ---- People ----
  const peopleRows = staff
    .filter((p) => !ql || [p.name, p.role].some((v) => v.toLowerCase().includes(ql)))
    .map((p) => ({
      p,
      on: active.filter((o) => o.team?.includes(p.id)),
      todayH: hours((w) => w.staffId === p.id && w.date === day),
      weekH: hours((w) => w.staffId === p.id && w.date >= wk && w.date <= day),
    }))
    .filter((r) => show !== "unstaffed" || r.todayH === 0)
    .sort((a, b) => Number(a.todayH > 0) - Number(b.todayH > 0) || a.p.name.localeCompare(b.p.name));

  // ---- Daily reports ----
  const from = period === "today" ? day : period === "all" ? "0000" : shiftDay(day, -(Number(period) - 1));
  const reports = logs
    .filter((w) => w.date >= from && w.date <= day)
    .filter((w) => !person || w.staffId === person)
    .filter((w) => !ql || [name(w.staffId), order(w.orderId)?.no ?? "", order(w.orderId)?.client ?? "", w.task ?? "", w.notes ?? ""].some((v) => v.toLowerCase().includes(ql)))
    .sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || "").localeCompare(a.createdAt || ""));
  const days = [...new Set(reports.map((w) => w.date))];

  const pickTab = (t: Tab) => {
    setProject("");
    setTab(t);
    setShow("all");
  };

  return (
    <PortalShell title="Project manager" sub={settings.company} name={me.name}>
      {project ? (
        <PmProject data={data} orderId={project} onBack={() => setProject("")} onAssign={() => setAssigning(orders.find((o) => o.id === project) ?? null)} />
      ) : (
      <>
      <div className="top">
        <div>
          <h2>Projects</h2>
          <p>Choose who works on each project and follow their daily reports.</p>
        </div>
        <button className="btn" onClick={() => setCreating(true)}><Icon name="plus" size={16} /> New project</button>
      </div>

      <div className="toolbar">
        <div className="tabs">
          <button className={tab === "dashboard" ? "on" : ""} onClick={() => pickTab("dashboard")}>Dashboard</button>
          <button className={tab === "orders" ? "on" : ""} onClick={() => pickTab("orders")}>Projects <span className="count">{orders.length}</span></button>
          <button className={tab === "people" ? "on" : ""} onClick={() => pickTab("people")}>People <span className="count">{staff.length}</span></button>
          <button className={tab === "reports" ? "on" : ""} onClick={() => pickTab("reports")}>Daily reports</button>
        </div>
      </div>

      {tab === "dashboard" && <PmDashboard data={data} onOpen={setProject} />}

      {tab !== "dashboard" && (
        <div className="summary">
          <div><span className="k">Running projects</span><span className="v">{active.length}</span>{active.some((o) => !o.team?.length) && <span className="late">{active.filter((o) => !o.team?.length).length} with no team</span>}</div>
          <div><span className="k">Team</span><span className="v">{staff.length}</span></div>
          <div><span className="k">Reported today</span><span className={"v " + (reportedToday.length < staff.length ? "bad" : "ok")}>{reportedToday.length} of {staff.length}</span></div>
          <div><span className="k">Hours this week</span><span className="v">{hours((w) => w.date >= wk && w.date <= day).toLocaleString("en-IN")} h</span></div>
        </div>
      )}

      {tab === "orders" && (
        <div className="panel">
          <FilterBar q={q} onQ={setQ} placeholder="Search project, client, service, site" count={orderRows.length} noun="projects">
            <FilterSelect label="Show" value={show} onChange={setShow} options={[["active", `Open (${active.length})`], ["unstaffed", "No team yet"], ["all", `All (${orders.length})`]]} />
            <FilterSelect label="Person" value={person} onChange={setPerson} options={[["", "Anyone"], ...staff.map((p) => [p.id, p.name] as [string, string])]} />
          </FilterBar>
          <div className="tablewrap">
            <table>
              <thead><tr><th>Project</th><th>Team</th><th className="num">This week</th><th>Status</th><th></th></tr></thead>
              <tbody>
                {orderRows.length === 0 && <Empty cols={5}>No projects here</Empty>}
                {orderRows.map((o) => {
                  const team = (o.team ?? []).filter((id) => staff.some((p) => p.id === id));
                  const wh = hours((w) => w.orderId === o.id && w.date >= wk && w.date <= day);
                  return (
                    <tr key={o.id} className="rowlink" onClick={() => setProject(o.id)}>
                      <td><b>{o.no}</b><div className="muted clip" title={`${o.client} · ${o.material}`}>{o.client} · {o.material}</div></td>
                      <td>
                        {team.length ? (
                          <div className="names" title={team.map(name).join(", ")}>
                            {team.slice(0, 3).map((id) => <span key={id} className="name-tag">{name(id).split(" ")[0]}</span>)}
                            {team.length > 3 && <span className="name-tag more">+{team.length - 3}</span>}
                          </div>
                        ) : (
                          <span className="pill p-warn">No team</span>
                        )}
                      </td>
                      <td className="num">{wh ? `${wh} h` : <span className="muted">—</span>}</td>
                      <td><Badge s={o.status} /></td>
                      <td className="actions" onClick={(ev) => ev.stopPropagation()}><button className="btn sm ghost" onClick={() => setAssigning(o)}><Icon name="clients" size={15} /> Assign</button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "people" && (
        <div className="panel">
          <FilterBar q={q} onQ={setQ} placeholder="Search name or role" count={peopleRows.length} noun="people">
            <FilterSelect label="Show" value={show} onChange={setShow} options={[["all", "Everyone"], ["unstaffed", "Not reported today"]]} />
          </FilterBar>
          <div className="tablewrap">
            <table>
              <thead><tr><th>Person</th><th>Working on</th><th>Today</th><th className="num">This week</th><th></th></tr></thead>
              <tbody>
                {peopleRows.length === 0 && <Empty cols={5}>No one here</Empty>}
                {peopleRows.map(({ p, on, todayH, weekH }) => (
                  <tr key={p.id}>
                    <td><b>{p.name}</b><div className="muted">{p.role}</div></td>
                    <td>
                      {on.length ? (
                        <div className="names" title={on.map((o) => `${o.no} · ${o.client}`).join("\n")}>
                          {on.slice(0, 3).map((o) => <span key={o.id} className="name-tag">{o.no.split("/").pop()}</span>)}
                          {on.length > 3 && <span className="name-tag more">+{on.length - 3}</span>}
                        </div>
                      ) : (
                        <span className="pill p-warn">No projects</span>
                      )}
                    </td>
                    <td>{todayH ? <span className="pill p-ok">{todayH} h reported</span> : <span className="pill p-bad">Not reported</span>}</td>
                    <td className="num">{weekH ? `${weekH} h` : <span className="muted">—</span>}</td>
                    <td className="actions"><button className="btn sm ghost" onClick={() => { setPerson(p.id); setTab("reports"); setShow("all"); }}>Reports</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "reports" && (
        <div className="panel">
          <FilterBar q={q} onQ={setQ} placeholder="Search person, project, task, details" count={reports.length} noun="entries">
            <FilterSelect label="Period" value={period} onChange={setPeriod} options={[["7", "Last 7 days"], ["today", "Today"], ["14", "Last 14 days"], ["30", "Last 30 days"], ["all", "Last 90 days"]]} />
            <FilterSelect label="Person" value={person} onChange={setPerson} options={[["", "Everyone"], ...staff.map((p) => [p.id, p.name] as [string, string])]} />
          </FilterBar>
          {reports.length === 0 ? (
            <table><tbody><Empty cols={1}>No reports for these filters</Empty></tbody></table>
          ) : (
            days.map((d) => {
              const list = reports.filter((w) => w.date === d);
              return (
                <div key={d} className="day-group">
                  <div className="day-head">
                    <b>{d === day ? "Today" : d === shiftDay(day, -1) ? "Yesterday" : new Date(d + "T00:00:00").toLocaleDateString("en-IN", { weekday: "long" })}</b>
                    <span className="muted">{fmtDate(d)} · {new Set(list.map((w) => w.staffId)).size} people</span>
                    <span className="day-tot">{list.reduce((s, w) => s + w.hours, 0)} h</span>
                  </div>
                  <div className="tablewrap">
                    <table>
                      <tbody>
                        {list.map((w) => (
                          <tr key={w.id}>
                            <td style={{ width: "18%" }}><b>{name(w.staffId)}</b></td>
                            <td style={{ width: "20%" }}><b>{order(w.orderId)?.no ?? "—"}</b><div className="muted clip">{order(w.orderId)?.client}</div></td>
                            <td className="wrap"><span className="rep-task">{w.task || "Work"}</span><div className="muted">{w.notes || "—"}</div></td>
                            <td>{w.status ? <span className={`rep-status rs-${w.status}`}>{REPORT_STATUS[w.status]}</span> : <span className="muted">—</span>}</td>
                            <td className="num"><b>{w.hours} h</b>{w.createdAt && <div className="muted">{new Date(w.createdAt).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}</div>}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      </>
      )}

      {assigning && <AssignModal order={assigning} staff={staff} onClose={() => setAssigning(null)} onSave={async (team) => !!(await send({ action: "assign", orderId: assigning.id, team }))} />}
      {creating && <NewProjectPm data={data} send={send} onClose={() => setCreating(false)} onCreated={(id) => setProject(id)} />}
    </PortalShell>
  );
}

function AssignModal({ order, staff, onClose, onSave }: { order: PortalOrder; staff: { id: string; name: string; role: string }[]; onClose: () => void; onSave: (team: string[]) => Promise<boolean> }) {
  const [picked, setPicked] = useState<string[]>(order.team ?? []);
  const [q, setQ] = useState("");
  const shown = staff.filter((p) => !q || `${p.name} ${p.role}`.toLowerCase().includes(q.toLowerCase()));
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const save = async () => {
    if (await onSave(picked)) onClose();
  };
  return (
    <Modal
      title={`Assign team · ${order.no}`}
      onClose={onClose}
      footer={
        <>
          <button className="btn ghost" onClick={onClose}>Cancel</button>
          <button className="btn" onClick={save}>Save</button>
        </>
      }
    >
      <div className="muted" style={{ marginBottom: 10 }}>{order.client} · {order.material}</div>
      <div className="pick-head">
        <input className="pick-search" placeholder="Search name or role" value={q} onChange={(e) => setQ(e.target.value)} />
        <span className="muted">{picked.length} selected</span>
        <button className="link" onClick={() => setPicked([])}>Clear</button>
      </div>
      <div className="pick-list">
        {shown.map((p) => (
          <label key={p.id} className={"pick" + (picked.includes(p.id) ? " on" : "")}>
            <input type="checkbox" checked={picked.includes(p.id)} onChange={() => toggle(p.id)} />
            <span className="pick-main"><b>{p.name}</b><span className="muted">{p.role}</span></span>
          </label>
        ))}
      </div>
    </Modal>
  );
}
