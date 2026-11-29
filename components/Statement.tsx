"use client";

import Link from "next/link";
import { useState } from "react";
import { useDb } from "./DbProvider";
import { useDialogs } from "./Dialogs";
import { Icon } from "./icons";
import { VERDICT_CLASS } from "./OrderCost";
import { Badge, Empty, IconBtn } from "./ui";
import { invoicePdf, statementPdf } from "@/lib/pdf";
import { fmtDate, invTotal, money, moneyR, r2, today } from "@/lib/calc";
import { DateRange, presetRange, type Range } from "./DateRange";

const drcr = (n: number) => (Math.abs(n) < 0.005 ? money(0) : `${money(Math.abs(n))} ${n > 0 ? "Dr" : "Cr"}`);

export interface LedgerEntry { id: string; date: string; kind: "inv" | "pay"; ref: string; label: string; debit: number; credit: number }

/** All invoice and payment entries for a client, oldest first. */
export function ledgerFor(db: ReturnType<typeof useDb>["db"], clientId: string): LedgerEntry[] {
  const out: LedgerEntry[] = [];
  for (const i of db.invoices) if (i.clientId === clientId) out.push({ id: i.id, date: i.date, kind: "inv", ref: i.no, label: i.material, debit: invTotal(i), credit: 0 });
  for (const p of db.payments) {
    const i = db.invoices.find((x) => x.id === p.invoiceId);
    if (i?.clientId === clientId) out.push({ id: p.id, date: p.date, kind: "pay", ref: i.no, label: p.mode + (p.ref ? " · " + p.ref : ""), debit: 0, credit: Number(p.amount) || 0 });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || (a.debit ? -1 : 1));
}

export default function Statement({ clientId, onCollect, onEdit }: { clientId: string; onCollect: (invoiceId: string) => void; onEdit: () => void }) {
  const { db, calc } = useDb();
  const { open, dialog } = useDialogs();
  const [tab, setTab] = useState<"invoices" | "ledger" | "orders">("invoices");
  const [openOnly, setOpenOnly] = useState(false);
  // Ledger period: "All time" means no limit
  const [range, setRange] = useState<Range>(() => presetRange("all"));
  const from = range.key === "all" ? "" : range.from;
  const to = range.key === "all" ? "" : range.to;
  const c = db.clients.find((x) => x.id === clientId);
  if (!c)
    return (
      <div className="empty">
        Client not found. <Link href="/clients">Back to clients</Link>
      </div>
    );
  const orders = db.orders.filter((o) => o.clientId === clientId).sort((a, b) => b.date.localeCompare(a.date));
  const st = calc.clientStats(clientId);
  const now = today();

  const invoices = db.invoices.filter((i) => i.clientId === clientId).sort((a, b) => b.date.localeCompare(a.date));
  const shown = openOnly ? invoices.filter((i) => calc.invBal(i) > 0.5) : invoices;
  const payCount = db.payments.filter((p) => invoices.some((i) => i.id === p.invoiceId)).length;

  const all = ledgerFor(db, clientId);
  const opening = r2(all.filter((e) => from && e.date < from).reduce((s, e) => s + e.debit - e.credit, 0));
  const entries = all.filter((e) => (!from || e.date >= from) && (!to || e.date <= to));
  let run = opening;
  const rows = entries.map((e) => ({ ...e, bal: (run = r2(run + e.debit - e.credit)) }));
  const periodDr = entries.reduce((s, e) => s + e.debit, 0);
  const periodCr = entries.reduce((s, e) => s + e.credit, 0);

  return (
    <div className="detail">
      <div className="crumbs">
        <Link href="/clients">Clients</Link>
        <span>›</span>
        <span>{c.name}</span>
      </div>
      <div className="top">
        <div className="st-id">
          <div style={{ minWidth: 0 }}>
            <h2>{c.name}</h2>
            <div className="st-meta">
              {[c.contact, c.phone, c.gstin && "GSTIN " + c.gstin, c.city, c.creditDays ? `${c.creditDays} days credit` : ""].filter(Boolean).join("  ·  ") || "No contact details"}
            </div>
          </div>
        </div>
        <div className="top-actions">
          <button className="btn ghost" onClick={onEdit}><Icon name="edit" size={16} /> Edit</button>
          <button className="btn" onClick={() => statementPdf(db, calc, clientId, { from, to })}>
            <Icon name="download" size={16} /> Statement PDF
          </button>
        </div>
      </div>

      <div className="hero-kpis">
        <div className="hk">
          <span className="k">Billed</span>
          <span className="v">{moneyR(st.billed)}</span>
          <span className="s">{invoices.length} invoice{invoices.length === 1 ? "" : "s"}</span>
        </div>
        <div className="hk">
          <span className="k">Received</span>
          <span className="v ok">{moneyR(st.paid)}</span>
          <span className="s"><span className="mini-prog"><i style={{ width: `${Math.min(100, st.pct)}%` }} /></span> {st.pct.toFixed(0)}% collected</span>
        </div>
        <div className="hk">
          <span className="k">Balance due</span>
          <span className={"v " + (st.bal > 0.5 ? "" : "ok")}>{moneyR(Math.max(0, st.bal))}</span>
          <span className="s">{st.overdue > 0.5 ? <span className="late">{moneyR(st.overdue)} overdue</span> : st.bal > 0.5 ? "nothing overdue" : "all settled"}</span>
        </div>
        <div className="hk">
          <span className="k">Projects</span>
          <span className="v">{orders.length}</span>
          <span className="s">{orders.filter((o) => o.status !== "Completed" && o.status !== "Cancelled").length} open · fee {moneyR(orders.filter((o) => o.status !== "Cancelled").reduce((t, o) => t + o.qty * o.rate, 0))}</span>
        </div>
      </div>

      <div className="toolbar" style={{ marginBottom: 10 }}>
        <div className="tabs">
          <button className={tab === "invoices" ? "on" : ""} onClick={() => setTab("invoices")}>Invoices <span className="count">{invoices.length}</span></button>
          <button className={tab === "ledger" ? "on" : ""} onClick={() => setTab("ledger")}>Ledger <span className="count">{all.length}</span></button>
          <button className={tab === "orders" ? "on" : ""} onClick={() => setTab("orders")}>Projects <span className="count">{orders.length}</span></button>
        </div>
        {tab === "invoices" ? (
          <label className="check">
            <input type="checkbox" checked={openOnly} onChange={(e) => setOpenOnly(e.target.checked)} /> Unpaid only
          </label>
        ) : tab === "ledger" ? (
          <div style={{ marginLeft: "auto" }}><DateRange value={range} onChange={setRange} align="right" /></div>
        ) : null}
      </div>

      <div className="panel st-table">
        <div className="tablewrap">
          {tab === "orders" ? (
            <table>
              <thead><tr><th>Project</th><th>Service</th><th className="num">Fee</th><th>Result</th><th>Status</th><th></th></tr></thead>
              <tbody>
                {orders.length === 0 && <Empty cols={6}>No projects yet</Empty>}
                {orders.map((o) => {
                  const e = calc.orderEcon(o);
                  return (
                    <tr key={o.id}>
                      <td><Link className="link" href={`/orders/${o.id}`}>{o.no}</Link><div className="muted">{fmtDate(o.date)}</div></td>
                      <td>{o.material}</td>
                      <td className="num">{moneyR(e.value)}</td>
                      <td><span className={"pill " + (VERDICT_CLASS[e.verdict] || "p-none")}>{e.verdict}</span></td>
                      <td><Badge s={o.status} /></td>
                      <td className="actions"><IconBtn icon="edit" title="Edit project" onClick={() => open.order(o.id)} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : tab === "invoices" ? (
            <table>
              <thead>
                <tr><th>Invoice</th><th>Due</th><th className="num">Amount</th><th className="num">Balance</th><th>Status</th><th></th></tr>
              </thead>
              <tbody>
                {shown.length === 0 && <Empty cols={6}>{openOnly ? "No unpaid invoices" : "No invoices yet"}</Empty>}
                {shown.map((i) => {
                  const status = calc.invStatus(i);
                  const late = i.due ? Math.round((new Date(now).getTime() - new Date(i.due).getTime()) / 864e5) : 0;
                  return (
                    <tr key={i.id}>
                      <td><b>{i.no}</b><div className="muted">{fmtDate(i.date)}</div></td>
                      <td>
                        {fmtDate(i.due) || "—"}
                        {status === "Overdue" && <div className="late">{late} days late</div>}
                      </td>
                      <td className="num">{money(invTotal(i))}</td>
                      <td className="num"><b>{money(Math.max(0, calc.invBal(i)))}</b></td>
                      <td><Badge s={status} /></td>
                      <td className="actions">
                        {status !== "Paid" && <IconBtn icon="payments" title="Record payment" go onClick={() => onCollect(i.id)} />}
                        <IconBtn icon="download" title="Invoice PDF" onClick={() => invoicePdf(db, calc, i.id)} />
                        <IconBtn icon="edit" title="Edit invoice" onClick={() => open.invoice(i.id)} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <table className="ledger">
              <thead>
                <tr><th>Date</th><th>Particulars</th><th className="num">Debit</th><th className="num">Credit</th><th className="num">Balance</th><th></th></tr>
              </thead>
              <tbody>
                <tr className="ob">
                  <td>{from ? fmtDate(from) : "—"}</td>
                  <td colSpan={3}><b>Opening balance</b></td>
                  <td className="num"><b>{drcr(opening)}</b></td>
                  <td></td>
                </tr>
                {rows.length === 0 && <Empty cols={6}>No transactions in this period</Empty>}
                {rows.map((e, idx) => (
                  <tr key={idx}>
                    <td>{fmtDate(e.date)}</td>
                    <td>
                      <div className="who">
                        <span className={"lg-ic " + e.kind}><Icon name={e.kind === "inv" ? "invoices" : "trendUp"} size={14} /></span>
                        <div style={{ minWidth: 0 }}>
                          <b>{e.kind === "inv" ? "Invoice" : "Payment"} · {e.ref}</b>
                          <div className="muted clip" style={{ maxWidth: 300 }} title={e.label}>{e.label}</div>
                        </div>
                      </div>
                    </td>
                    <td className="num">{e.debit ? money(e.debit) : ""}</td>
                    <td className="num amt-in">{e.credit ? money(e.credit) : ""}</td>
                    <td className="num">{drcr(e.bal)}</td>
                    <td className="actions"><IconBtn icon="edit" title={e.kind === "inv" ? "Edit invoice" : "Edit payment"} onClick={() => (e.kind === "inv" ? open.invoice(e.id) : open.payment(e.id))} /></td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td>{to ? fmtDate(to) : fmtDate(now)}</td>
                  <td>Closing balance</td>
                  <td className="num">{money(periodDr)}</td>
                  <td className="num">{money(periodCr)}</td>
                  <td className="num">{drcr(run)}</td>
                </tr>
              </tfoot>
            </table>
          )}
        </div>
      </div>
      {dialog}
    </div>
  );
}
