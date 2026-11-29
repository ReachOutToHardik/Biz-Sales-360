"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useDb } from "@/components/DbProvider";
import { Donut, HBars, SERIES, toSlices } from "@/components/Charts";
import { DateRange, presetRange, type Range } from "@/components/DateRange";
import { WorkInsights } from "@/components/WorkInsights";
import { FilterSelect, PageTop } from "@/components/ui";
import { moneyR, short } from "@/lib/calc";
import { PageSkeleton } from "@/components/Skeleton";

/** Owner's view of the team: hours, labour cost and spend, for any date range. */
export default function AnalyticsPage() {
  const { db, calc, loaded } = useDb();
  const router = useRouter();
  const [range, setRange] = useState<Range>(() => presetRange("month"));
  const [project, setProject] = useState("");
  const [client, setClient] = useState("");
  if (!loaded) return <PageSkeleton kind="dashboard" />;

  const orders = db.orders
    .filter((o) => o.status !== "Cancelled")
    .filter((o) => !client || o.clientId === client)
    .sort((a, b) => b.date.localeCompare(a.date));
  const ids = new Set(project ? [project] : orders.map((o) => o.id));
  const logs = db.workLogs
    .filter((w) => ids.has(w.orderId))
    .map((w) => ({ ...w, cost: w.hours * (w.rate || 0) }));
  const insightOrders = orders.map((o) => ({ id: o.id, no: o.no, material: o.material, client: calc.clientName(o.clientId), status: o.status, team: o.team }));
  const staff = db.staff.filter((p) => p.active || logs.some((w) => w.staffId === p.id)).map((p) => ({ id: p.id, name: p.name, role: p.role }));

  // Spend in range: expenses by type, and labour + expenses by project
  const exp = db.expenses.filter((e) => ids.has(e.orderId) && e.date >= range.from && e.date <= range.to);
  const cats = [...new Set(exp.map((e) => e.category))];
  const byCat = toSlices(cats.map((c) => ({ label: c, value: exp.filter((e) => e.category === c).reduce((s, e) => s + e.amount, 0) })));
  const inLogs = logs.filter((w) => w.date >= range.from && w.date <= range.to);
  const spendRows = orders
    .map((o) => {
      const labour = inLogs.filter((w) => w.orderId === o.id).reduce((s, w) => s + w.cost, 0);
      const other = exp.filter((e) => e.orderId === o.id).reduce((s, e) => s + e.amount, 0);
      return { label: `${o.no} · ${o.material}`, sub: `${calc.clientName(o.clientId)} · team ${moneyR(labour)} · expenses ${moneyR(other)}`, value: labour + other, onClick: () => router.push(`/orders/${o.id}`) };
    });
  const money = (n: number) => short(n);

  return (
    <>
      <PageTop title="Team hours & cost" sub="Hours, team cost and spending for the dates you pick." />

      <div className="dash-bar">
        <div className="dash-filters">
          <DateRange value={range} onChange={setRange} />
          <FilterSelect label="Client" value={client} onChange={(v) => { setClient(v); setProject(""); }} options={[["", "All clients"], ...db.clients.slice().sort((a, b) => a.name.localeCompare(b.name)).map((c) => [c.id, c.name] as [string, string])]} />
          <FilterSelect label="Project" value={project} onChange={setProject} options={[["", "All projects"], ...orders.map((o) => [o.id, `${o.no} · ${o.material}`] as [string, string])]} />
        </div>
        <div className="dash-facts">
          <span><b>{orders.filter((o) => o.status !== "Completed").length}</b> running</span>
          <span><b>{staff.length}</b> people</span>
        </div>
      </div>

      <WorkInsights logs={logs} orders={insightOrders} staff={staff} range={range} money={money} onOpen={(id) => router.push(`/orders/${id}`)} />

      <div className="wi-grid wide">
        <section className="panel chart-panel">
          <h3>Spend by project <small>team cost + expenses · click to open</small></h3>
          <div className="pad"><HBars rows={spendRows} unit={moneyR} color={SERIES[1]} limit={8} /></div>
        </section>
        <section className="panel chart-panel">
          <h3>Expenses by type <small>{moneyR(exp.reduce((s, e) => s + e.amount, 0))} in range</small></h3>
          <div className="pad"><Donut slices={byCat} centerLabel="expenses" unit={money} /></div>
        </section>
      </div>
    </>
  );
}
