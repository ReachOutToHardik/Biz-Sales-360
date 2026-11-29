"use client";

import Link from "next/link";
import { useState } from "react";
import { useDb } from "./DbProvider";
import { useDialogs } from "./Dialogs";
import { ProjectDocs } from "./ProjectDocs";
import { invoicePdf } from "@/lib/pdf";
import { Icon } from "./icons";
import { ask, toast } from "./Notify";
import { Badge, Bar, Empty, IconBtn } from "./ui";
import { fmtDate, invTotal, money, moneyR, qtyFmt, shiftDay, today } from "@/lib/calc";
import { REPORT_STATUS } from "@/lib/types";
import { DayBars, Donut, toSlices, type DayBar } from "./Charts";

export const VERDICT_CLASS: Record<string, string> = {
  Profitable: "p-ok",
  "Low margin": "p-warn",
  "May lose money": "p-bad",
  "Losing money": "p-bad",
  "No costs yet": "p-none",
  Cancelled: "p-none",
};
export const pctText = (n: number | null) => (n === null ? "—" : `${n.toFixed(1)}%`);

/** Project page: money, hours, who worked on it, daily reports, expenses and invoices. */
export default function OrderCost({
  orderId,
  onLogHours,
  onExpense,
  onEditOrder,
  onInvoice,
  onAssign,
}: {
  orderId: string;
  onLogHours: (logId?: string) => void;
  onExpense: (expenseId?: string) => void;
  onEditOrder: () => void;
  onInvoice: () => void;
  onAssign: () => void;
}) {
  const { db, calc, update } = useDb();
  const { open, dialog } = useDialogs();
  const [tab, setTab] = useState<"overview" | "team" | "labour" | "expenses" | "invoices" | "docs">("overview");
  const [docCount, setDocCount] = useState<number | null>(null);
  const o = db.orders.find((x) => x.id === orderId);
  if (!o)
    return (
      <div className="empty">
        Project not found. <Link href="/orders">Back to projects</Link>
      </div>
    );
  const invoices = db.invoices.filter((i) => i.orderId === orderId).sort((a, b) => b.date.localeCompare(a.date));
  const e = calc.orderEcon(o);
  const unit = db.settings.unit;
  const logs = db.workLogs.filter((w) => w.orderId === orderId).sort((a, b) => b.date.localeCompare(a.date));
  const exps = db.expenses.filter((x) => x.orderId === orderId).sort((a, b) => b.date.localeCompare(a.date));

  // People with costs on this order, plus anyone assigned who hasn't logged anything yet
  const assigned = new Set(o.team ?? []);
  const costed = calc.orderTeam(orderId);
  const team = [
    ...costed,
    ...[...assigned].filter((id) => !costed.some((m) => m.id === id)).map((id) => ({ id, staff: db.staff.find((p) => p.id === id), hours: 0, labour: 0, expenses: 0, total: 0, orders: 0 })),
  ];
  const teamTotal = team.reduce((t, m) => ({ hours: t.hours + m.hours, labour: t.labour + m.labour, expenses: t.expenses + m.expenses, total: t.total + m.total }), { hours: 0, labour: 0, expenses: 0, total: 0 });
  const sharedExp = exps.filter((x) => !x.staffId).reduce((sum, x) => sum + x.amount, 0);

  const del = async (kind: "log" | "exp", id: string) => {
    if (!(await ask({ title: kind === "log" ? "Delete hours entry?" : "Delete expense?", confirmText: "Delete", danger: true }))) return;
    await update((d) => {
      if (kind === "log") d.workLogs = d.workLogs.filter((w) => w.id !== id);
      else d.expenses = d.expenses.filter((x) => x.id !== id);
    });
    toast("Deleted");
  };

  const costShare = (n: number) => (e.cost > 0 ? (n / e.cost) * 100 : 0);
  const billedGross = invoices.reduce((t, i) => t + invTotal(i), 0);
  const paid = invoices.reduce((t, i) => t + calc.invPaid(i), 0);

  // Overview charts
  const h = (n: number) => `${Math.round(n * 10) / 10} h`;
  const sumH = (l: typeof logs) => l.reduce((t, w) => t + w.hours, 0);
  const totalHours = sumH(logs);
  const dates = [...new Set(logs.map((w) => w.date))].sort();
  const workDays = dates.length;
  const lastDay = dates[dates.length - 1];
  const byPerson = toSlices([...new Set(logs.map((w) => w.staffId))].map((id) => ({ label: calc.staffName(id), value: sumH(logs.filter((w) => w.staffId === id)) })));
  const taskOf = (w: (typeof logs)[number]) => w.task?.trim() || "Not specified";
  const byTask = toSlices([...new Set(logs.map(taskOf))].map((t) => ({ label: t, value: sumH(logs.filter((w) => taskOf(w) === t)) })));
  const days: DayBar[] = [];
  if (dates.length) {
    const endDay = lastDay < shiftDay(today(), -45) ? lastDay : today();
    const startDay = dates[0] > shiftDay(endDay, -44) ? dates[0] : shiftDay(endDay, -44);
    for (let d = startDay; d <= endDay; d = shiftDay(d, 1)) {
      const list = logs.filter((w) => w.date === d);
      days.push({ date: d, hours: sumH(list), people: new Set(list.map((w) => w.staffId)).size, detail: list.map((w) => `${calc.staffName(w.staffId).split(" ")[0]} ${w.hours}h`).join(", ") });
    }
  }

  return (
    <div className="detail">
      <div className="crumbs">
        <Link href="/orders">Projects</Link>
        <span>›</span>
        <span>{o.no}</span>
      </div>
      <div className="top pv-head">
        <div style={{ minWidth: 0 }}>
          <div className="pv-no">{o.no} <Badge s={o.status} /></div>
          <h2>{o.material}</h2>
          <div className="st-meta">
            <Link href={`/clients/${o.clientId}`}>{calc.clientName(o.clientId)}</Link>
            {o.site && <span>{o.site}</span>}
            <span>Started {fmtDate(o.date)}</span>
            {lastDay && <span>Last report {fmtDate(lastDay)}</span>}
          </div>
        </div>
        <div className="top-actions">
          <button className="btn ghost" onClick={onEditOrder}><Icon name="edit" size={16} /> Edit</button>
          <button className="btn ghost" onClick={onInvoice}><Icon name="invoices" size={16} /> New invoice</button>
          <button className="btn ghost" onClick={() => onExpense()}><Icon name="plus" size={16} /> Add expense</button>
          <button className="btn" onClick={() => onLogHours()}><Icon name="clock" size={16} /> Add hours</button>
        </div>
      </div>

      <div className="pv-money">
        <div>
          <span className="k">Fee</span>
          <span className="v">{moneyR(e.value)}</span>
          <span className="s">{qtyFmt(o.qty)} {unit} × {money(o.rate)} · before GST</span>
        </div>
        <div>
          <span className="k">Billed</span>
          <span className="v">{moneyR(e.revenue)}</span>
          <span className="pv-bar"><i style={{ width: `${Math.round(e.progress * 100)}%` }} /></span>
          <span className="s">{Math.round(e.progress * 100)}% of the fee · received {moneyR(paid)} of {moneyR(billedGross)}</span>
        </div>
        <div>
          <span className="k">Spent</span>
          <span className="v">{moneyR(e.cost)}</span>
          <span className="s">Team {moneyR(e.labour)} · expenses {moneyR(e.expenses)}</span>
        </div>
        <div>
          <span className="k">{e.done ? "Profit" : "Expected profit"} <span className={"pill " + VERDICT_CLASS[e.verdict]}>{e.verdict}</span></span>
          <span className={"v " + (e.projProfit < 0 ? "bad" : "ok")}>{moneyR(e.projProfit)}</span>
          <span className="s">{e.done ? `Margin ${pctText(e.margin)}` : `${moneyR(e.profit)} so far · ${pctText(e.projMargin)} margin if costs keep going like this`}</span>
        </div>
      </div>

      <div className="toolbar" style={{ marginBottom: 10 }}>
        <div className="tabs">
          <button className={tab === "overview" ? "on" : ""} onClick={() => setTab("overview")}>Overview</button>
          <button className={tab === "team" ? "on" : ""} onClick={() => setTab("team")}>Team <span className="count">{team.length}</span></button>
          <button className={tab === "labour" ? "on" : ""} onClick={() => setTab("labour")}>Daily reports <span className="count">{logs.length}</span></button>
          <button className={tab === "expenses" ? "on" : ""} onClick={() => setTab("expenses")}>Expenses <span className="count">{exps.length}</span></button>
          <button className={tab === "invoices" ? "on" : ""} onClick={() => setTab("invoices")}>Invoices <span className="count">{invoices.length}</span></button>
          <button className={tab === "docs" ? "on" : ""} onClick={() => setTab("docs")}>Documents{docCount !== null && <span className="count">{docCount}</span>}</button>
        </div>
      </div>

      {tab === "overview" && (
        <>
          <div className="wi-grid wide">
            <section className="panel chart-panel">
              <h3>Hours per day <small>{h(totalHours)} in total · {workDays} days worked</small></h3>
              <div className="pad">{logs.length ? <DayBars days={days} /> : <div className="empty">No hours yet. Choose a team and they can send daily reports.</div>}</div>
            </section>
            <section className="panel chart-panel">
              <h3>Where the money went <small>{moneyR(e.cost)}</small></h3>
              <div className="pad oc-bars">
                <div className="oc-row"><span>Team time</span><Bar pct={costShare(e.labour)} /><b>{moneyR(e.labour)}</b></div>
                {[...new Set(exps.map((x) => x.category))]
                  .map((cat) => ({ cat, amt: exps.filter((x) => x.category === cat).reduce((s, x) => s + x.amount, 0) }))
                  .sort((a, b) => b.amt - a.amt)
                  .map(({ cat, amt }) => <div className="oc-row" key={cat}><span>{cat}</span><Bar pct={costShare(amt)} /><b>{moneyR(amt)}</b></div>)}
                {e.cost === 0 && <div className="muted">Nothing spent yet.</div>}
              </div>
            </section>
          </div>
          <div className="wi-grid">
            <section className="panel chart-panel">
              <h3>Who worked on it <small>share of hours</small></h3>
              <div className="pad"><Donut slices={byPerson} centerLabel="hours" /></div>
            </section>
            <section className="panel chart-panel">
              <h3>Type of work <small>share of hours</small></h3>
              <div className="pad"><Donut slices={byTask} centerLabel="hours" /></div>
            </section>
          </div>
          <section className="panel">
            <h3>Latest reports <button className="link wlink" onClick={() => setTab("labour")}>See all</button></h3>
            <div className="list">
              {logs.length === 0 && <div className="empty">No reports yet</div>}
              {logs.slice(0, 6).map((w) => (
                <div key={w.id} className="li">
                  <span className="li-main">
                    <span className="li-title">{calc.staffName(w.staffId)} · {w.task || "Work"}</span>
                    <span className="li-sub">{w.notes || "—"}</span>
                  </span>
                  {w.status && <span className={`rep-status rs-${w.status}`}>{REPORT_STATUS[w.status]}</span>}
                  <span className="muted" style={{ whiteSpace: "nowrap" }}>{fmtDate(w.date)}</span>
                  <b className="li-amt">{h(w.hours)}</b>
                </div>
              ))}
            </div>
          </section>
        </>
      )}

      {tab === "docs" && <ProjectDocs orderId={o.id} onCount={setDocCount} />}

      {tab !== "overview" && tab !== "docs" && (
      <div className="panel st-table">
        {tab === "team" && (
          <div className="filterbar">
            <span className="muted" style={{ fontSize: 13 }}>
              {assigned.size ? `${assigned.size} assigned` : "No one assigned yet"}
            </span>
            <span style={{ marginLeft: "auto", display: "flex", gap: 8 }}>
              <button className="btn ghost sm" onClick={onAssign}><Icon name="clients" size={15} /> Choose team</button>
            </span>
          </div>
        )}
        <div className="tablewrap">
          {tab === "invoices" ? (
            <table>
              <thead><tr><th>Invoice</th><th className="num">Qty</th><th className="num">Amount</th><th className="num">Balance</th><th>Status</th><th></th></tr></thead>
              <tbody>
                {invoices.length === 0 && <Empty cols={6}>No invoices on this project yet</Empty>}
                {invoices.map((i) => (
                  <tr key={i.id}>
                    <td><b>{i.no}</b><div className="muted">{fmtDate(i.date)}</div></td>
                    <td className="num">{qtyFmt(i.qty)} {unit}</td>
                    <td className="num">{money(invTotal(i))}</td>
                    <td className="num"><b>{money(Math.max(0, calc.invBal(i)))}</b></td>
                    <td><Badge s={calc.invStatus(i)} /></td>
                    <td className="actions">
                      {calc.invStatus(i) !== "Paid" && <IconBtn icon="payments" title="Record payment" go onClick={() => open.payment(undefined, i.id)} />}
                      <IconBtn icon="download" title="Invoice PDF" onClick={() => invoicePdf(db, calc, i.id)} />
                      <IconBtn icon="edit" title="Edit invoice" onClick={() => open.invoice(i.id)} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : tab === "team" ? (
            <table>
              <thead>
                <tr><th>Person</th><th className="num">Hours</th><th className="num">Time cost</th><th className="num">Travel, stay etc.</th><th className="num">Total cost</th><th>Share</th><th></th></tr>
              </thead>
              <tbody>
                {team.length === 0 && <Empty cols={6}>Nobody is on this project yet. Click “Choose team”.</Empty>}
                {team.map((m) => (
                  <tr key={m.id}>
                    <td>
                      <b>{m.staff?.name ?? "—"}</b>
                      {!assigned.has(m.id) && <span className="pill p-none" style={{ marginLeft: 6 }}>Not assigned</span>}
                      <div className="muted">{m.staff?.role} · {money(m.staff?.rate ?? 0)}/hr</div>
                    </td>
                    <td className="num">{m.hours.toLocaleString("en-IN")}</td>
                    <td className="num">{money(m.labour)}</td>
                    <td className="num">{m.expenses ? money(m.expenses) : <span className="muted">—</span>}</td>
                    <td className="num"><b>{money(m.total)}</b></td>
                    <td><Bar pct={costShare(m.total)} /></td>
                    <td className="actions">{m.staff && <IconBtn icon="edit" title="Edit person (cost per hour)" onClick={() => open.staff(m.id)} />}</td>
                  </tr>
                ))}
                {sharedExp > 0 && (
                  <tr>
                    <td><b>Shared costs</b><div className="muted">Not tagged to a person</div></td>
                    <td className="num">—</td>
                    <td className="num">—</td>
                    <td className="num">{money(sharedExp)}</td>
                    <td className="num"><b>{money(sharedExp)}</b></td>
                    <td><Bar pct={costShare(sharedExp)} /></td>
                  </tr>
                )}
              </tbody>
              {team.length > 0 && (
                <tfoot>
                  <tr>
                    <td>Full team · {team.length} {team.length === 1 ? "person" : "people"}</td>
                    <td className="num">{teamTotal.hours.toLocaleString("en-IN")}</td>
                    <td className="num">{money(teamTotal.labour)}</td>
                    <td className="num">{money(teamTotal.expenses + sharedExp)}</td>
                    <td className="num">{money(e.cost)}</td>
                    <td></td>
                  </tr>
                </tfoot>
              )}
            </table>
          ) : tab === "labour" ? (
            <table>
              <thead><tr><th>Date</th><th>Person</th><th>Type of work</th><th>What they did</th><th>Status</th><th className="num">Hours</th><th className="num">Cost</th><th></th></tr></thead>
              <tbody>
                {logs.length === 0 && <Empty cols={8}>No reports on this project yet</Empty>}
                {logs.map((w) => {
                  const s = db.staff.find((x) => x.id === w.staffId);
                  return (
                    <tr key={w.id}>
                      <td>{fmtDate(w.date)}</td>
                      <td><b>{s?.name ?? "—"}</b><div className="muted">{s?.role}</div></td>
                      <td>{w.task || <span className="muted">—</span>}</td>
                      <td><span className="clip" style={{ maxWidth: 260 }}>{w.notes || "—"}</span></td>
                      <td>{w.status ? <span className={`rep-status rs-${w.status}`}>{REPORT_STATUS[w.status]}</span> : <span className="muted">—</span>}</td>
                      <td className="num">{w.hours}</td>
                      <td className="num"><b>{money(w.hours * w.rate)}</b><div className="muted">{money(w.rate)}/hr</div></td>
                      <td className="actions">
                        <IconBtn icon="edit" title="Edit" onClick={() => onLogHours(w.id)} />
                        <IconBtn icon="trash" title="Delete" danger onClick={() => del("log", w.id)} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <table>
              <thead><tr><th>Date</th><th>Type</th><th>Person</th><th>Notes</th><th className="num">Amount</th><th></th></tr></thead>
              <tbody>
                {exps.length === 0 && <Empty cols={6}>No expenses on this project yet</Empty>}
                {exps.map((x) => (
                  <tr key={x.id}>
                    <td>{fmtDate(x.date)}</td>
                    <td>{x.category}</td>
                    <td>{x.staffId ? calc.staffName(x.staffId) : <span className="muted">Shared</span>}</td>
                    <td><span className="clip" style={{ maxWidth: 260 }}>{x.notes || "—"}</span></td>
                    <td className="num"><b>{money(x.amount)}</b></td>
                    <td className="actions">
                      <IconBtn icon="edit" title="Edit" onClick={() => onExpense(x.id)} />
                      <IconBtn icon="trash" title="Delete" danger onClick={() => del("exp", x.id)} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
      )}
      {dialog}
    </div>
  );
}
