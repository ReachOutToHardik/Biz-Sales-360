"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useDb } from "@/components/DbProvider";
import { useDialogs } from "@/components/Dialogs";
import { DateRange, daysBetween, presetRange, previousRange, type Range } from "@/components/DateRange";
import { Delta } from "@/components/WorkInsights";
import { Ring, Sparkline, TrendChart, type Series } from "@/components/TrendCharts";
import { Icon } from "@/components/icons";
import { Badge, statusLabel } from "@/components/ui";
import { fmtDate, invTotal, moneyR, r2, shiftDay, short, today, weekStart, workingDays } from "@/lib/calc";
import type { Invoice } from "@/lib/types";
import { PageSkeleton } from "@/components/Skeleton";
import { loadAppearance } from "@/lib/appearance";

const daysFrom = (a: string, b: string) => Math.round((Date.parse(a) - Date.parse(b)) / 864e5);
function greeting() {
  const h = Number(new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", hourCycle: "h23" }).format(new Date()));
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}
function useRange() {
  const [range, setRange] = useState<Range>(() => presetRange("fy"));
  useEffect(() => {
    try {
      const s = JSON.parse(localStorage.getItem("bs360.range") || "null") as Range | null;
      if (s?.key === "custom" && s.from && s.to) setRange(s);
      else if (s?.key) setRange(presetRange(s.key));
    } catch {}
  }, []);
  return [range, (r: Range) => { setRange(r); try { localStorage.setItem("bs360.range", JSON.stringify(r)); } catch {} }] as const;
}

export default function Dashboard() {
  const { db, calc, loaded } = useDb();
  const { open, dialog } = useDialogs();
  const router = useRouter();
  const [range, setRange] = useRange();
  const [hello, setHello] = useState("Welcome back");
  useEffect(() => setHello(greeting()), []);
  // "Open on" in Settings › Appearance: go to the chosen page once per visit
  useEffect(() => {
    try {
      if (sessionStorage.getItem("bs360.opened")) return;
      sessionStorage.setItem("bs360.opened", "1");
      const start = loadAppearance().start;
      if (start && start !== "/") router.replace(start);
    } catch {}
  }, [router]);

  const m = useMemo(() => {
    const now = today();
    const inR = (r: Range) => (d: string) => d >= r.from && d <= r.to;
    const cur = inR(range), prev = inR(previousRange(range));
    const base = (i: Invoice) => r2((Number(i.qty) || 0) * (Number(i.rate) || 0) + (Number(i.other) || 0));
    const sumInv = (f: (d: string) => boolean, v: (i: Invoice) => number) => r2(db.invoices.filter((i) => f(i.date)).reduce((s, i) => s + v(i), 0));
    const sumPay = (f: (d: string) => boolean) => r2(db.payments.filter((p) => f(p.date)).reduce((s, p) => s + (Number(p.amount) || 0), 0));
    const costIn = (f: (d: string) => boolean) => r2(db.workLogs.filter((w) => f(w.date)).reduce((s, w) => s + w.hours * (w.rate || 0), 0) + db.expenses.filter((e) => f(e.date)).reduce((s, e) => s + e.amount, 0));

    // Buckets for the charts: weeks for short ranges, months otherwise (max 12)
    const end = range.to < now ? range.to : now;
    const weekly = daysBetween(range.from, end) <= 62;
    const buckets: { label: string; full: string; from: string; to: string }[] = [];
    if (weekly) {
      for (let w = weekStart(range.from); w <= end; w = shiftDay(w, 7)) buckets.push({ label: new Date(w + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short" }), full: `Week of ${fmtDate(w)}`, from: w, to: shiftDay(w, 6) });
    } else {
      for (let d = new Date(end.slice(0, 7) + "-01T00:00:00"); buckets.length < 12; d.setMonth(d.getMonth() - 1)) {
        const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
        if (ym < range.from.slice(0, 7) && buckets.length) break;
        buckets.unshift({ label: d.toLocaleDateString("en-IN", { month: "short" }), full: d.toLocaleDateString("en-IN", { month: "long", year: "numeric" }), from: ym + "-01", to: ym + "-31" });
      }
    }
    const within = (b: { from: string; to: string }) => (d: string) => d >= b.from && d <= b.to && cur(d);
    const billedS = buckets.map((b) => sumInv(within(b), invTotal));
    const recdS = buckets.map((b) => sumPay(within(b)));
    const costS = buckets.map((b) => costIn(within(b)));
    const incomeS = buckets.map((b) => sumInv(within(b), base));
    const profitS = incomeS.map((v, i) => r2(v - costS[i]));

    const billed = sumInv(cur, invTotal), billedPrev = sumInv(prev, invTotal);
    const recd = sumPay(cur), recdPrev = sumPay(prev);
    const income = sumInv(cur, base), cost = costIn(cur);
    const profit = r2(income - cost), profitPrev = r2(sumInv(prev, base) - costIn(prev));

    // Owed right now
    const open = db.invoices.filter((i) => calc.invBal(i) > 0.5);
    const owed = r2(open.reduce((s, i) => s + calc.invBal(i), 0));
    const aging = [
      { label: "Not due yet", value: 0, color: "#0f766e" },
      { label: "1–30 days late", value: 0, color: "#eda100" },
      { label: "31–60 days late", value: 0, color: "#eb6834" },
      { label: "60+ days late", value: 0, color: "#dc2626" },
    ];
    for (const i of open) { const late = i.due ? daysFrom(now, i.due) : 0; aging[late <= 0 ? 0 : late <= 30 ? 1 : late <= 60 ? 2 : 3].value += calc.invBal(i); }
    const overdue = open.filter((i) => calc.invStatus(i) === "Overdue").sort((a, b) => (a.due || "").localeCompare(b.due || ""));
    const dueSoon = open.filter((i) => i.due && i.due >= now && daysFrom(i.due, now) <= 15).sort((a, b) => (a.due || "").localeCompare(b.due || ""));

    // Projects pipeline
    const STAT = [["Pending", "#94a3b8"], ["In Progress", "#2a78d6"], ["Submitted", "#6250d6"], ["Completed", "#1baf7a"]] as const;
    const pipeline = STAT.map(([s, color]) => {
      const list = db.orders.filter((o) => o.status === s);
      return { s, color, n: list.length, fee: list.reduce((t, o) => t + o.qty * o.rate, 0) };
    });
    const pipeTotal = pipeline.reduce((t, p) => t + p.n, 0);
    const running = db.orders.filter((o) => o.status === "In Progress" || o.status === "Submitted" || o.status === "Pending");
    const toBill = running.reduce((t, o) => t + Math.max(0, o.qty * o.rate - calc.orderEcon(o).revenue), 0);

    // Top clients in range
    const byClient = new Map<string, number>();
    for (const i of db.invoices.filter((i) => cur(i.date))) byClient.set(i.clientId, (byClient.get(i.clientId) ?? 0) + invTotal(i));
    const topClients = [...byClient.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);

    // Team this month: hours logged vs hours paid so far
    const mStart = now.slice(0, 8) + "01";
    const paidH = workingDays(mStart, now, db.settings.weeklyOff) * (db.settings.workHours || 8);
    const team = db.staff.filter((p) => p.active).map((p) => {
      const h = db.workLogs.filter((w) => w.staffId === p.id && w.date >= mStart && w.date <= now).reduce((s, w) => s + w.hours, 0);
      return { p, h, pct: paidH ? Math.min(150, Math.round((h / paidH) * 100)) : 0 };
    }).sort((a, b) => b.pct - a.pct);
    const teamPct = team.length && paidH ? Math.round((team.reduce((s, t) => s + t.h, 0) / (paidH * team.length)) * 100) : 0;

    // Activity feed
    type Ev = { date: string; icon: "payments" | "invoices" | "orders" | "alert"; text: string; sub: string; href: string; tone?: string };
    const ev: Ev[] = [];
    for (const p of db.payments) { const i = db.invoices.find((x) => x.id === p.invoiceId); ev.push({ date: p.date, icon: "payments", text: `${moneyR(p.amount)} received`, sub: `${calc.clientName(i?.clientId)} · ${i?.no ?? ""}`, href: i ? `/clients/${i.clientId}` : "/payments", tone: "ok" }); }
    for (const i of db.invoices) ev.push({ date: i.date, icon: "invoices", text: `Invoice ${i.no} raised`, sub: `${calc.clientName(i.clientId)} · ${moneyR(invTotal(i))}`, href: i.orderId ? `/orders/${i.orderId}` : "/invoices" });
    for (const o of db.orders) ev.push({ date: o.date, icon: "orders", text: `New project ${o.no}`, sub: `${calc.clientName(o.clientId)} · ${o.material}`, href: `/orders/${o.id}` });
    for (const w of db.workLogs.filter((w) => w.status === "blocked")) ev.push({ date: w.date, icon: "alert", text: `${calc.staffName(w.staffId)} is blocked`, sub: w.notes || "", href: `/orders/${w.orderId}`, tone: "bad" });
    const feed = ev.filter((e) => e.date <= now).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8);

    return { weekly, buckets, billedS, recdS, costS, profitS, billed, billedPrev, recd, recdPrev, profit, profitPrev, income, cost, owed, open, aging, overdue, dueSoon, pipeline, pipeTotal, running, toBill, topClients, team, teamPct, paidH, feed };
  }, [db, calc, range]);

  if (!loaded) return <PageSkeleton kind="dashboard" />;
  const margin = m.income > 0 ? Math.round((m.profit / m.income) * 100) : 0;
  const odAmt = m.overdue.reduce((s, i) => s + calc.invBal(i), 0);
  const topMax = Math.max(1, ...m.topClients.map(([, v]) => v));
  const series: Series[] = [
    { name: "Billed", color: "#cbd5e1", values: m.billedS, kind: "bar" },
    { name: "Received", color: "#0f766e", values: m.recdS, kind: "bar" },
    { name: "Costs", color: "#eb6834", values: m.costS, kind: "line" },
  ];

  return (
    <>
      <div className="dash-head">
        <div>
          <h2>{hello}</h2>
          <p className="muted">{new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" })} · {db.settings.company}</p>
        </div>
        <div className="dash-head-r">
          <DateRange value={range} onChange={setRange} align="right" />
          <button className="btn" onClick={() => open.payment()}><Icon name="payments" size={16} /> Record payment</button>
        </div>
      </div>

      {db.clients.length === 0 && <div className="note">No data yet. Use <b>+ New</b> at the top to add your first client and project.</div>}

      {/* KPI cards */}
      <div className="kpi4">
        <div className="kcard">
          <div className="kc-top"><span className="kc-ico b"><Icon name="invoices" size={16} /></span>Billed</div>
          <div className="kc-v">{moneyR(m.billed)}</div>
          <div className="kc-s"><Delta now={m.billed} before={m.billedPrev} /> vs previous period</div>
          <Sparkline values={m.billedS} color="#2a78d6" />
        </div>
        <div className="kcard">
          <div className="kc-top"><span className="kc-ico g"><Icon name="payments" size={16} /></span>Received</div>
          <div className="kc-v">{moneyR(m.recd)}</div>
          <div className="kc-s"><Delta now={m.recd} before={m.recdPrev} /> · {m.billed ? Math.round((m.recd / m.billed) * 100) : 0}% of billed</div>
          <Sparkline values={m.recdS} color="#0f766e" />
        </div>
        <div className="kcard">
          <div className="kc-top"><span className="kc-ico p"><Icon name="trendUp" size={16} /></span>Profit <small>fees − costs</small></div>
          <div className={"kc-v " + (m.profit < 0 ? "neg" : "")}>{moneyR(m.profit)}</div>
          <div className="kc-s"><Delta now={m.profit} before={m.profitPrev} /> · {margin}% margin</div>
          <Sparkline values={m.profitS} color="#6250d6" />
        </div>
        <Link href="/invoices" className="kcard link-card">
          <div className="kc-top"><span className="kc-ico o"><Icon name="clock" size={16} /></span>To collect <small>today</small></div>
          <div className="kc-v">{moneyR(m.owed)}</div>
          <div className="kc-s">{odAmt > 0.5 ? <span className="late">{short(odAmt)} overdue · {m.overdue.length} invoices</span> : "Nothing overdue"}</div>
          <div className="kc-bar">{m.aging.map((a) => a.value > 0 && <i key={a.label} style={{ flex: a.value, background: a.color }} />)}</div>
        </Link>
      </div>

      <div className="dgrid">
        <section className="dcard span-8">
          <header><h3>Money in and out</h3><span className="muted">{m.weekly ? "per week" : "per month"}</span></header>
          <TrendChart labels={m.buckets} series={series} fmt={short} />
        </section>

        <section className="dcard span-4">
          <header><h3>Who owes us</h3><Link href="/clients" className="wlink">All clients</Link></header>
          <div className="owe2">
            <Ring parts={m.aging} center={short(m.owed)} sub="to collect" />
            <div className="ring-legend">
              {m.aging.map((a) => <span key={a.label}><i style={{ background: a.color }} />{a.label}<b>{short(a.value)}</b></span>)}
            </div>
          </div>
        </section>

        <section className="dcard span-4">
          <header><h3>Projects</h3><Link href="/orders" className="wlink">All projects</Link></header>
          <div className="pipe-bar">{m.pipeline.map((p) => p.n > 0 && <i key={p.s} style={{ flex: p.n, background: p.color }} title={`${statusLabel(p.s)}: ${p.n}`} />)}</div>
          <div className="pipe-list">
            {m.pipeline.map((p) => (
              <Link key={p.s} href="/orders" className="pipe-row"><i style={{ background: p.color }} /><span>{statusLabel(p.s)}</span><b>{p.n}</b><em>{short(p.fee)}</em></Link>
            ))}
          </div>
          <div className="dc-foot"><span className="muted">Still to bill on open projects</span><b>{moneyR(m.toBill)}</b></div>
        </section>

        <section className="dcard span-4">
          <header><h3>Top clients</h3><span className="muted">billed in period</span></header>
          <div className="top-list">
            {m.topClients.length === 0 && <div className="muted">No invoices in this period</div>}
            {m.topClients.map(([id, v], i) => (
              <Link key={id} href={`/clients/${id}`} className="top-row">
                <span className="rank">{i + 1}</span>
                <span className="top-main"><b>{calc.clientName(id)}</b><span className="hb-track"><i style={{ width: `${(v / topMax) * 100}%`, background: "var(--brand)" }} /></span></span>
                <em>{short(v)}</em>
              </Link>
            ))}
          </div>
        </section>

        <section className="dcard span-4">
          <header><h3>Team this month</h3><span className="muted">hours logged vs paid</span></header>
          <div className="util-head"><b>{m.teamPct}%</b><span className="muted">of paid hours logged on projects ({m.paidH} h each so far)</span></div>
          <div className="util-list">
            {m.team.slice(0, 6).map(({ p, h, pct }) => (
              <Link key={p.id} href="/work-log" className="util-row">
                <span className="avatar">{p.name.split(" ").map((x) => x[0]).join("").slice(0, 2)}</span>
                <span className="util-main"><b>{p.name}</b><span className="hb-track"><i style={{ width: `${Math.min(100, pct)}%`, background: pct < 50 ? "#eda100" : "var(--brand)" }} /></span></span>
                <em>{Math.round(h)} h</em>
              </Link>
            ))}
          </div>
        </section>

        <section className="dcard span-7">
          <header><h3>To collect</h3><Link href="/invoices" className="wlink">All invoices</Link></header>
          <table className="mini-table">
            <thead><tr><th>Client</th><th>Invoice</th><th>Due</th><th className="num">Balance</th><th /></tr></thead>
            <tbody>
              {m.overdue.length + m.dueSoon.length === 0 && <tr><td colSpan={5} className="dt-empty">Nothing overdue or due in the next 15 days</td></tr>}
              {[...m.overdue, ...m.dueSoon].slice(0, 7).map((i) => {
                const late = i.due ? daysFrom(today(), i.due) : 0;
                return (
                  <tr key={i.id} className="click" onClick={() => router.push(`/clients/${i.clientId}`)}>
                    <td><b>{calc.clientName(i.clientId)}</b></td>
                    <td className="muted">{i.no}</td>
                    <td>{late > 0 ? <span className="late">{late} days late</span> : <span className="muted">{late === 0 ? "today" : `in ${-late} days`}</span>}</td>
                    <td className="num"><b>{moneyR(calc.invBal(i))}</b></td>
                    <td className="actions" onClick={(e) => e.stopPropagation()}><button className="btn sm ghost" onClick={() => open.payment(undefined, i.id)}>Collect</button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>

        <section className="dcard span-5">
          <header><h3>Latest activity</h3></header>
          <div className="feed">
            {m.feed.map((e, k) => (
              <Link key={k} href={e.href} className="feed-row">
                <span className={"feed-ico " + (e.tone ?? "")}><Icon name={e.icon} size={14} /></span>
                <span className="feed-main"><b>{e.text}</b><small>{e.sub}</small></span>
                <em>{daysFrom(today(), e.date) === 0 ? "Today" : daysFrom(today(), e.date) === 1 ? "Yesterday" : fmtDate(e.date)}</em>
              </Link>
            ))}
          </div>
        </section>

        <section className="dcard span-12">
          <header><h3>Open projects</h3><Link href="/orders" className="wlink">See all {m.running.length}</Link></header>
          <table className="mini-table">
            <thead><tr><th>Project</th><th>Client</th><th className="num">Fee</th><th>Billed</th><th className="num">Spent</th><th className="num">Expected profit</th><th>Status</th></tr></thead>
            <tbody>
              {m.running.slice(0, 6).map((o) => {
                const e = calc.orderEcon(o);
                return (
                  <tr key={o.id} className="click" onClick={() => router.push(`/orders/${o.id}`)}>
                    <td><b>{o.no}</b><div className="muted dt-sub">{o.material}</div></td>
                    <td>{calc.clientName(o.clientId)}</td>
                    <td className="num">{short(e.value)}</td>
                    <td><span className="cell-prog"><span className="mini-prog"><i style={{ width: `${Math.round(e.progress * 100)}%` }} /></span><small>{Math.round(e.progress * 100)}%</small></span></td>
                    <td className="num">{short(e.cost)}</td>
                    <td className={"num " + (e.projProfit < 0 ? "neg" : "pos")}><b>{short(e.projProfit)}</b></td>
                    <td>{o.team?.length ? <Badge s={o.status} /> : <span className="pill p-bad">No team</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      </div>
      {dialog}
    </>
  );
}
