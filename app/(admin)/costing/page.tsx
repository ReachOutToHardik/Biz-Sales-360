"use client";

import { useRouter } from "next/navigation";
import { useMemo } from "react";
import { useDb } from "@/components/DbProvider";
import { DataTable, type Col } from "@/components/DataTable";
import { pctText, VERDICT_CLASS } from "@/components/OrderCost";
import { Badge, PageTop, statusLabel } from "@/components/ui";
import { moneyR, r2, short } from "@/lib/calc";
import type { Order } from "@/lib/types";
import { PageSkeleton } from "@/components/Skeleton";

type Row = { o: Order; e: ReturnType<ReturnType<typeof useDb>["calc"]["orderEcon"]>; client: string };

/** Reports › Profit by project: what each project earned, cost and should end up making. */
export default function ProfitPage() {
  const { db, calc, loaded } = useDb();
  const router = useRouter();
  const rows: Row[] = useMemo(
    () => db.orders.filter((o) => o.status !== "Cancelled").map((o) => ({ o, e: calc.orderEcon(o), client: calc.clientName(o.clientId) })),
    [db, calc],
  );
  if (!loaded) return <PageSkeleton />;

  const costed = rows.filter((r) => r.e.cost > 0);
  const t = costed.reduce((a, { e }) => ({ rev: a.rev + e.revenue, cost: a.cost + e.cost, team: a.team + e.labour, exp: a.exp + e.expenses, proj: a.proj + e.projProfit }), { rev: 0, cost: 0, team: 0, exp: 0, proj: 0 });
  const profit = r2(t.rev - t.cost);
  const margin = t.rev ? Math.round((profit / t.rev) * 100) : 0;
  const top = [...costed].sort((a, b) => b.e.projProfit - a.e.projProfit);
  const best = top.slice(0, 5);
  const worst = top.slice(-3).reverse().filter((r) => !best.includes(r));
  const maxAbs = Math.max(1, ...top.map((r) => Math.abs(r.e.projProfit)));

  const columns: Col<Row>[] = [
    { key: "no", label: "Project", get: (r) => r.o.no, render: (r) => <b>{r.o.no}</b>, sub: (r) => r.o.material, width: "26%" },
    { key: "client", label: "Client", get: (r) => r.client, pick: true },
    { key: "status", label: "Status", get: (r) => statusLabel(r.o.status), pick: true, render: (r) => <Badge s={r.o.status} />, hidden: true },
    { key: "fee", label: "Fee", get: (r) => r.e.value, type: "money", total: true },
    { key: "billed", label: "Billed", get: (r) => r.e.revenue, type: "money", total: true, sub: (r) => `${Math.round(r.e.progress * 100)}% of fee` },
    { key: "team", label: "Team cost", get: (r) => r.e.labour, type: "money", total: true, sub: (r) => `${r.e.hours} h` },
    { key: "exp", label: "Expenses", get: (r) => r.e.expenses, type: "money", total: true },
    { key: "profit", label: "Profit so far", get: (r) => r.e.profit, type: "money", total: true, render: (r) => <b className={r.e.profit < 0 ? "neg" : ""}>{moneyR(r.e.profit)}</b>, sub: (r) => pctText(r.e.margin) },
    { key: "proj", label: "Expected profit", get: (r) => r.e.projProfit, type: "money", total: true, render: (r) => <b className={r.e.projProfit < 0 ? "neg" : "pos"}>{moneyR(r.e.projProfit)}</b>, sub: (r) => pctText(r.e.projMargin) },
    { key: "result", label: "Result", get: (r) => r.e.verdict, pick: true, render: (r) => <span className={"pill " + VERDICT_CLASS[r.e.verdict]}>{r.e.verdict}</span> },
  ];

  const Bar = ({ r }: { r: Row }) => (
    <button className="pl-row" onClick={() => router.push(`/orders/${r.o.id}`)}>
      <span className="pl-name"><b>{r.o.no}</b><small>{r.o.material}</small></span>
      <span className="pl-track">
        <i className={r.e.projProfit < 0 ? "neg" : ""} style={{ width: `${(Math.abs(r.e.projProfit) / maxAbs) * 100}%` }} />
      </span>
      <b className={r.e.projProfit < 0 ? "neg" : "pos"}>{short(r.e.projProfit)}</b>
    </button>
  );

  return (
    <>
      <PageTop title="Profit by project" sub="What each project earned, what it cost us, and what it should end up making." />

      <div className="hero-kpis">
        <div className="hk"><span className="k">Fees billed <small>before GST</small></span><span className="v">{moneyR(t.rev)}</span><span className="s">{costed.length} projects with costs</span></div>
        <div className="hk"><span className="k">Our cost</span><span className="v">{moneyR(t.cost)}</span><span className="s">Team {short(t.team)} · expenses {short(t.exp)}</span></div>
        <div className="hk"><span className="k">Profit so far</span><span className={"v " + (profit < 0 ? "bad" : "ok")}>{moneyR(profit)}</span><span className="s">{margin}% margin</span></div>
        <div className="hk"><span className="k">Expected profit <small>when all finish</small></span><span className={"v " + (t.proj < 0 ? "bad" : "ok")}>{moneyR(t.proj)}</span><span className="s">{rows.filter((r) => r.e.verdict === "May lose money" || r.e.verdict === "Losing money").length} may lose money</span></div>
      </div>

      <div className="wi-grid">
        <section className="panel chart-panel">
          <h3>Most profitable <small>expected profit</small></h3>
          <div className="pad pl-list">{best.length ? best.map((r) => <Bar key={r.o.id} r={r} />) : <div className="muted">No costs logged yet</div>}</div>
        </section>
        <section className="panel chart-panel">
          <h3>Least profitable <small>watch these</small></h3>
          <div className="pad pl-list">{worst.length ? worst.map((r) => <Bar key={r.o.id} r={r} />) : <div className="muted">Nothing to flag</div>}</div>
        </section>
      </div>

      <DataTable
        id="profit"
        title="Profit by project"
        rows={rows}
        defaultSort={{ key: "proj", dir: -1 }}
        rowKey={(r) => r.o.id}
        columns={columns}
        search={(r) => [r.o.no, r.o.material, r.client].join(" ")}
        views={[
          { key: "all", label: "All", test: () => true },
          { key: "profit", label: "In profit", test: (r) => r.e.verdict === "In profit" },
          { key: "low", label: "Low margin", test: (r) => r.e.verdict === "Low margin", tone: "warn" },
          { key: "risk", label: "Losing / may lose", test: (r) => r.e.verdict === "May lose money" || r.e.verdict === "Losing money", tone: "bad" },
          { key: "none", label: "No costs yet", test: (r) => r.e.verdict === "No costs yet" },
        ]}
        onRowClick={(r) => router.push(`/orders/${r.o.id}`)}
      />
    </>
  );
}
