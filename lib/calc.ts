import type { Db, Invoice, InvoiceStatus, Order } from "./types";

export const r2 = (n: unknown) => Math.round((Number(n) || 0) * 100) / 100;
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const inr0 = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
/** ₹ with paise only when there are paise: ₹12,500 / ₹12,500.50 */
const clean = (n: unknown) => (Math.abs(r2(n)) < 0.005 ? 0 : r2(n));
export const money = (n: unknown) => (clean(n) % 1 === 0 ? inr0.format(clean(n)) : inr.format(clean(n)));
/** Whole rupees, for headline figures. */
export const moneyR = (n: unknown) => inr0.format(Math.round(Number(n) || 0) || 0);
/** ₹1,128.5 Cr / ₹82.3 L style short amounts for charts and summaries. */
export function short(n: number) {
  const a = Math.abs(n);
  const f = (v: number, d: number) => v.toLocaleString("en-IN", { maximumFractionDigits: d });
  if (a >= 1e7) return "₹" + f(n / 1e7, 2) + " Cr";
  if (a >= 1e5) return "₹" + f(n / 1e5, 1) + " L";
  return moneyR(n);
}
export const qtyFmt =(n: unknown) => (Number(n) || 0).toLocaleString("en-IN", { maximumFractionDigits: 3 });

/** Today's date in India (YYYY-MM-DD), the same on the server and in any browser. */
const IST = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" });
export const today = () => IST.format(new Date());
export const addDays = (d: string, n: number) => {
  const x = new Date(d);
  x.setDate(x.getDate() + (Number(n) || 0));
  return x.toISOString().slice(0, 10);
};
export const fmtDate = (d?: string) =>
  d ? new Date(d + "T00:00:00").toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "";
export const pad = (n: number) => String(n).padStart(4, "0");

type Amounts = Pick<Invoice, "qty" | "rate" | "gst" | "other">;
export const invBase = (i: Amounts) => r2((Number(i.qty) || 0) * (Number(i.rate) || 0));
export const invTax = (i: Amounts) => r2((invBase(i) * (Number(i.gst) || 0)) / 100);
export const invTotal = (i: Amounts) => r2(invBase(i) + invTax(i) + (Number(i.other) || 0));

/** Hourly cost from a monthly cost, using the working days and hours in Settings. */
export const hourlyFromMonthly = (monthly: number, s: { workDays: number; workHours: number }) =>
  r2((Number(monthly) || 0) / Math.max(1, (Number(s.workDays) || 26) * (Number(s.workHours) || 8)));

/** Working days between two dates (inclusive), skipping the weekly off day. */
export function workingDays(from: string, to: string, weeklyOff: number) {
  if (!from || !to || to < from) return 0;
  let n = 0;
  for (let d = new Date(from + "T00:00:00"); d <= new Date(to + "T00:00:00"); d.setDate(d.getDate() + 1)) if (d.getDay() !== weeklyOff) n++;
  return n;
}

/** Read-only helpers bound to a snapshot of the database. */
export function makeCalc(db: Db) {
  const paidByInvoice = new Map<string, number>();
  for (const p of db.payments) paidByInvoice.set(p.invoiceId, (paidByInvoice.get(p.invoiceId) || 0) + (Number(p.amount) || 0));

  const invPaid = (i: Invoice) => r2(paidByInvoice.get(i.id) || 0);
  const invBal = (i: Invoice) => r2(invTotal(i) - invPaid(i));
  const invPct = (i: Invoice) => {
    const t = invTotal(i);
    return t > 0 ? Math.min(100, (invPaid(i) / t) * 100) : 0;
  };
  const invStatus = (i: Invoice): InvoiceStatus => {
    if (invBal(i) <= 0.5) return "Paid";
    if (i.due && i.due < today()) return "Overdue";
    return invPaid(i) > 0 ? "Partial" : "Unpaid";
  };
  const clientName = (id?: string) => db.clients.find((c) => c.id === id)?.name || "—";
  const clientStats = (cid: string) => {
    const inv = db.invoices.filter((i) => i.clientId === cid);
    const billed = r2(inv.reduce((s, i) => s + invTotal(i), 0));
    const paid = r2(inv.reduce((s, i) => s + invPaid(i), 0));
    const overdue = r2(inv.filter((i) => invStatus(i) === "Overdue").reduce((s, i) => s + invBal(i), 0));
    return { count: inv.length, billed, paid, bal: r2(billed - paid), overdue, pct: billed > 0 ? (paid / billed) * 100 : 0 };
  };
  const orderInvoicedQty = (o: Order, excludeInvoiceId?: string) =>
    db.invoices.filter((i) => i.orderId === o.id && i.id !== excludeInvoiceId).reduce((s, i) => s + (Number(i.qty) || 0), 0);

  // ---- Costing ----
  const sumBy = <T,>(rows: T[], key: (r: T) => string, val: (r: T) => number) => {
    const m = new Map<string, number>();
    for (const r of rows) m.set(key(r), (m.get(key(r)) || 0) + val(r));
    return m;
  };
  const labourByOrder = sumBy(db.workLogs, (w) => w.orderId, (w) => (Number(w.hours) || 0) * (Number(w.rate) || 0));
  const hoursByOrder = sumBy(db.workLogs, (w) => w.orderId, (w) => Number(w.hours) || 0);
  const expenseByOrder = sumBy(db.expenses, (e) => e.orderId, (e) => Number(e.amount) || 0);
  const staffName = (id?: string) => db.staff.find((s) => s.id === id)?.name || "—";

  /**
   * Money in vs money out for one order. Revenue is what we invoiced before GST (GST is not our income),
   * including freight billed to the client. The projection scales costs so far to the whole order using
   * how much of it has been billed, then compares with the full order value.
   */
  const orderEcon = (o: Order) => {
    const invs = db.invoices.filter((i) => i.orderId === o.id);
    const billedQty = invs.reduce((s, i) => s + (Number(i.qty) || 0), 0);
    const revenue = r2(invs.reduce((s, i) => s + invBase(i) + (Number(i.other) || 0), 0));
    const labour = r2(labourByOrder.get(o.id) || 0);
    const hours = r2(hoursByOrder.get(o.id) || 0);
    const expenses = r2(expenseByOrder.get(o.id) || 0);
    const cost = r2(labour + expenses);
    const value = r2((Number(o.qty) || 0) * (Number(o.rate) || 0));
    const progress = o.qty > 0 ? Math.min(1, billedQty / o.qty) : 0;
    const done = o.status === "Completed" || progress >= 0.999;
    const profit = r2(revenue - cost);
    const margin = revenue > 0 ? (profit / revenue) * 100 : null;

    const projRevenue = done ? revenue : progress > 0 ? Math.max(value, revenue / progress) : value;
    const projCost = done ? cost : progress > 0 ? cost / progress : cost;
    const projProfit = r2(projRevenue - projCost);
    const projMargin = projRevenue > 0 ? (projProfit / projRevenue) * 100 : null;

    type Verdict = "In profit" | "Low margin" | "May lose money" | "Losing money" | "No costs yet" | "Cancelled";
    let verdict: Verdict;
    if (o.status === "Cancelled") verdict = "Cancelled";
    else if (cost === 0) verdict = "No costs yet";
    else if (projProfit < 0) verdict = done ? "Losing money" : "May lose money";
    else if ((projMargin ?? 0) < 10) verdict = "Low margin";
    else verdict = "In profit";

    return { revenue, labour, hours, expenses, cost, profit, margin, value, progress, done, projRevenue: r2(projRevenue), projCost: r2(projCost), projProfit, projMargin, verdict };
  };

  /** What one person cost us: their hours × rate plus expenses tagged to them (hotel, travel…). Optionally for one order or a date range. */
  const staffStats = (staffId: string, opts: { orderId?: string; from?: string; to?: string } = {}) => {
    const { orderId, from = "0000-01-01", to = "9999-12-31" } = opts;
    const fits = (r: { orderId: string; date: string }) => (!orderId || r.orderId === orderId) && r.date >= from && r.date <= to;
    const logs = db.workLogs.filter((w) => w.staffId === staffId && fits(w));
    const exps = db.expenses.filter((e) => e.staffId === staffId && fits(e));
    const hours = r2(logs.reduce((s, w) => s + (Number(w.hours) || 0), 0));
    const labour = r2(logs.reduce((s, w) => s + (Number(w.hours) || 0) * (Number(w.rate) || 0), 0));
    const expenses = r2(exps.reduce((s, e) => s + (Number(e.amount) || 0), 0));
    return { hours, labour, expenses, total: r2(labour + expenses), orders: new Set([...logs, ...exps].map((r) => r.orderId)).size };
  };
  /** Everyone who has hours or expenses on an order, with their cost. */
  const orderTeam = (orderId: string) => {
    const ids = new Set([...db.workLogs, ...db.expenses].filter((r) => r.orderId === orderId && "staffId" in r && r.staffId).map((r) => r.staffId as string));
    return [...ids].map((id) => ({ staff: db.staff.find((s) => s.id === id), id, ...staffStats(id, { orderId }) })).sort((a, b) => b.total - a.total);
  };

  return { invPaid, invBal, invPct, invStatus, clientName, clientStats, orderInvoicedQty, staffName, orderEcon, staffStats, orderTeam };
}
export type OrderEcon = ReturnType<Calc["orderEcon"]>;
export type Calc = ReturnType<typeof makeCalc>;

/** Local-date helpers for day/week views. */
export const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const shiftDay = (day: string, n: number) => {
  const d = new Date(day + "T00:00:00");
  d.setDate(d.getDate() + n);
  return isoDay(d);
};
/** Monday of the week that contains `day`. */
export const weekStart = (day: string) => {
  const d = new Date(day + "T00:00:00");
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return isoDay(d);
};
