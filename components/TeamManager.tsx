"use client";

import Link from "next/link";
import { Fragment, useState } from "react";
import { useDb } from "./DbProvider";
import { ExportMenu } from "./ExportMenu";
import { useDialogs } from "./Dialogs";
import { Icon } from "./icons";
import LoginForm from "./LoginForm";
import { ask, toast } from "./Notify";
import { Badge, Empty, FilterBar, FilterSelect, IconBtn } from "./ui";
import { hourlyFromMonthly, money } from "@/lib/calc";
import type { Order, Staff } from "@/lib/types";

/** People on the team: monthly cost, hourly cost, and which orders they're on. */
export default function TeamManager() {
  const { db, calc, update } = useDb();
  const { open, dialog } = useDialogs();
  const [q, setQ] = useState("");
  const [show, setShow] = useState("active");
  const [openRows, setOpenRows] = useState<string[]>([]);
  const [loginFor, setLoginFor] = useState<Staff | null>(null);
  const toggleRow = (id: string) => setOpenRows((r) => (r.includes(id) ? r.filter((x) => x !== id) : [...r, id]));
  const s = db.settings;

  const ql = q.toLowerCase();
  const people = db.staff
    .filter((p) => (show === "all" ? true : show === "active" ? p.active : !p.active))
    .filter((p) => !ql || [p.name, p.role, p.phone || ""].some((v) => v.toLowerCase().includes(ql)))
    .sort((a, b) => a.name.localeCompare(b.name));
  const isActive = (o: Order) => o.status !== "Completed" && o.status !== "Cancelled";
  const assignedTo = (id: string) => db.orders.filter((o) => isActive(o) && o.team?.includes(id));
  /** Every order this person is on (assigned or has logged time), grouped by client; running orders first. */
  const workFor = (id: string) => {
    const orders = db.orders.filter(
      (o) => o.status !== "Cancelled" && (o.team?.includes(id) || db.workLogs.some((w) => w.orderId === o.id && w.staffId === id)),
    );
    const byClient = new Map<string, Order[]>();
    for (const o of orders) byClient.set(o.clientId, [...(byClient.get(o.clientId) ?? []), o]);
    return [...byClient.entries()]
      .map(([clientId, list]) => ({
        clientId,
        name: db.clients.find((c) => c.id === clientId)?.name ?? "—",
        orders: list.sort((a, b) => Number(isActive(b)) - Number(isActive(a)) || b.date.localeCompare(a.date)),
        active: list.filter(isActive).length,
      }))
      .sort((a, b) => b.active - a.active || a.name.localeCompare(b.name));
  };
  const outOfDate = db.staff.filter((p) => p.monthly && Math.abs(hourlyFromMonthly(p.monthly, s) - p.rate) >= 1);

  const recalcAll = async () => {
    await update((d) => {
      for (const p of d.staff) if (p.monthly) p.rate = hourlyFromMonthly(p.monthly, d.settings);
    });
    toast(`Hourly cost updated for ${outOfDate.length} ${outOfDate.length === 1 ? "person" : "people"}`);
  };

  const remove = async (id: string) => {
    const p = db.staff.find((x) => x.id === id);
    if (db.workLogs.some((w) => w.staffId === id) || db.expenses.some((x) => x.staffId === id)) {
      const ok = await ask({ title: `Mark ${p?.name} as inactive?`, message: "They have hours or expenses booked, so they can't be deleted. Inactive people are hidden from new entries.", confirmText: "Mark inactive" });
      if (ok) {
        await update((d) => void (d.staff.find((x) => x.id === id)!.active = false));
        toast("Marked inactive");
      }
      return;
    }
    if (!(await ask({ title: "Delete person?", message: <>“{p?.name}” will be removed.</>, confirmText: "Delete", danger: true }))) return;
    await update((d) => {
      d.staff = d.staff.filter((x) => x.id !== id);
      for (const o of d.orders) if (o.team) o.team = o.team.filter((t) => t !== id);
    });
    toast("Person deleted");
  };

  return (
    <>
      <div className="section-head">
        <div>
          <span className="muted">
            Hourly cost = monthly cost ÷ ({s.workDays} days × {s.workHours} h). Change these in Working time.
          </span>
        </div>
        <div className="top-actions">
          {outOfDate.length > 0 && (
            <button className="btn ghost" onClick={recalcAll}>
              <Icon name="clock" size={16} /> Recalculate {outOfDate.length} rate{outOfDate.length === 1 ? "" : "s"}
            </button>
          )}
          <ExportMenu
            build={() => ({
              title: "Team",
              file: "Team",
              filters: [show !== "all" && `Showing: ${show === "active" ? "Active" : "Inactive"}`, q && `Search: “${q}”`].filter(Boolean) as string[],
              rows: people,
              columns: [
                { header: "Name", get: (p) => p.name },
                { header: "Role", get: (p) => p.role },
                { header: "Phone", get: (p) => p.phone },
                { header: "Login", get: (p) => (p.email ? `${p.email} (${p.access === "manager" ? "Project manager" : "Team"})` : "") },
                { header: "Monthly cost", get: (p) => p.monthly, type: "money", total: true },
                { header: "Cost / hour", get: (p) => p.rate, type: "money" },
                { header: "Active projects", get: (p) => assignedTo(p.id).length, type: "number" },
                { header: "Status", get: (p) => (p.active ? "Active" : "Inactive") },
              ],
            })}
          />
          <button className="btn" onClick={() => open.staff()}><Icon name="plus" size={16} /> Add person</button>
        </div>
      </div>
      <div className="panel">
        <FilterBar q={q} onQ={setQ} placeholder="Search name, role, phone" count={people.length} noun="people">
          <FilterSelect label="Show" value={show} onChange={setShow} options={[["active", "Active"], ["inactive", "Inactive"], ["all", "Everyone"]]} />
          <button className="btn ghost sm" onClick={() => setOpenRows(openRows.length ? [] : people.map((p) => p.id))}>
            {openRows.length ? "Collapse all" : "Expand all"}
          </button>
        </FilterBar>
        <div className="tablewrap">
          <table>
            <thead>
              <tr><th>Person</th><th className="num">Monthly cost</th><th className="num">Per day</th><th className="num">Per hour</th><th>Working on</th><th>Login</th><th></th></tr>
            </thead>
            <tbody>
              {people.length === 0 && <Empty cols={7}>{db.staff.length ? "No one matches" : "No team yet. Click “Add person”."}</Empty>}
              {people.map((p) => {
                const on = assignedTo(p.id);
                const stale = p.monthly && Math.abs(hourlyFromMonthly(p.monthly, s) - p.rate) >= 1;
                const expanded = openRows.includes(p.id);
                const groups = expanded ? workFor(p.id) : [];
                const clientCount = new Set(on.map((o) => o.clientId)).size;
                return (
                  <Fragment key={p.id}>
                  <tr className={"rowlink" + (expanded ? " expanded" : "")} onClick={() => toggleRow(p.id)} aria-expanded={expanded}>
                    <td>
                      <span className={"caret" + (expanded ? " open" : "")}>›</span>
                      <b>{p.name}</b>
                      {!p.active && <span className="pill p-none" style={{ marginLeft: 6 }}>Inactive</span>}
                      <div className="muted">{p.role}{p.phone ? ` · ${p.phone}` : ""}</div>
                    </td>
                    <td className="num">{p.monthly ? money(p.monthly) : <span className="muted">—</span>}</td>
                    <td className="num">{money(p.rate * (s.workHours || 8))}</td>
                    <td className="num">
                      <b>{money(p.rate)}</b>
                      {stale && <div className="muted" style={{ fontSize: 11.5 }}>new rate {money(hourlyFromMonthly(p.monthly!, s))} after recalculating</div>}
                    </td>
                    <td>
                      {on.length ? (
                        <>
                          <b>{on.length} active project{on.length === 1 ? "" : "s"}</b>
                          <div className="muted">{clientCount} client{clientCount === 1 ? "" : "s"}</div>
                        </>
                      ) : (
                        <span className="muted">No active projects</span>
                      )}
                    </td>
                    <td onClick={(ev) => ev.stopPropagation()}>
                      {p.authId ? (
                        <button className="login-chip" onClick={() => setLoginFor(p)} title={p.email}>
                          <span className={"pill " + (p.access === "manager" ? "p-ok" : "p-none")}>{p.access === "manager" ? "Project manager" : "Team member"}</span>
                          <span className="muted clip" style={{ maxWidth: 170 }}>{p.email}</span>
                        </button>
                      ) : (
                        <button className="btn ghost sm" onClick={() => setLoginFor(p)}>Give login</button>
                      )}
                    </td>
                    <td className="actions" onClick={(ev) => ev.stopPropagation()}>
                      <IconBtn icon="edit" title="Edit" onClick={() => open.staff(p.id)} />
                      <IconBtn icon="trash" title="Delete" danger onClick={() => remove(p.id)} />
                    </td>
                  </tr>
                  {expanded && (
                    <tr className="sub">
                      <td colSpan={7}>
                        {groups.length === 0 ? (
                          <div className="muted wo-empty">Not on any project yet. Add them from a project&apos;s Team tab.</div>
                        ) : (
                          <div className="wo">
                            {groups.map((g) => (
                              <div key={g.clientId} className="wo-client">
                                <div className="wo-head">
                                  <Link href={`/clients/${g.clientId}`}>{g.name}</Link>
                                  <span className="muted">
                                    {g.active} active · {g.orders.length} order{g.orders.length === 1 ? "" : "s"}
                                  </span>
                                </div>
                                {g.orders.map((o) => {
                                  const st = calc.staffStats(p.id, { orderId: o.id });
                                  return (
                                    <Link key={o.id} href={`/orders/${o.id}`} className={"wo-order" + (isActive(o) ? "" : " done")}>
                                      <b>{o.no}</b>
                                      <span className="wo-mat">{o.material}</span>
                                      <Badge s={o.status} />
                                      <span className="wo-cost">{st.hours ? `${st.hours.toLocaleString("en-IN")} h · ${money(st.total)}` : "No hours yet"}</span>
                                    </Link>
                                  );
                                })}
                              </div>
                            ))}
                          </div>
                        )}
                      </td>
                    </tr>
                  )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      {dialog}
      {loginFor && <LoginForm person={loginFor} onClose={() => setLoginFor(null)} />}
    </>
  );
}
