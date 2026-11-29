"use client";

import { useRouter } from "next/navigation";
import { useMemo } from "react";
import { useDb } from "@/components/DbProvider";
import { useDialogs } from "@/components/Dialogs";
import { DataTable, type Col } from "@/components/DataTable";
import { ask, toast } from "@/components/Notify";
import { VERDICT_CLASS } from "@/components/OrderCost";
import { Badge, IconBtn, PageTop, statusLabel } from "@/components/ui";
import { moneyR } from "@/lib/calc";
import type { Order } from "@/lib/types";
import { PageSkeleton } from "@/components/Skeleton";
import { Icon } from "@/components/icons";

type Row = { o: Order; e: ReturnType<ReturnType<typeof useDb>["calc"]["orderEcon"]>; client: string; team: number; received: number };
const running = (s: string) => s === "In Progress" || s === "Submitted";

export default function ProjectsPage() {
  const { db, calc, loaded, update } = useDb();
  const { open, dialog } = useDialogs();
  const router = useRouter();

  const rows: Row[] = useMemo(
    () =>
      db.orders.map((o) => ({
        o,
        e: calc.orderEcon(o),
        client: calc.clientName(o.clientId),
        team: o.team?.length ?? 0,
        received: db.invoices.filter((i) => i.orderId === o.id).reduce((s, i) => s + calc.invPaid(i), 0),
      })),
    [db, calc],
  );
  if (!loaded) return <PageSkeleton />;

  const del = async (list: Row[]) => {
    const blocked = list.filter(({ o }) => db.invoices.some((i) => i.orderId === o.id));
    if (blocked.length) return toast(`${blocked.map((r) => r.o.no).join(", ")} ${blocked.length === 1 ? "has" : "have"} invoices. Delete those first.`, "error");
    const ids = new Set(list.map((r) => r.o.id));
    const n = db.workLogs.filter((w) => ids.has(w.orderId)).length + db.expenses.filter((x) => ids.has(x.orderId)).length;
    if (!(await ask({ title: list.length === 1 ? `Delete ${list[0].o.no}?` : `Delete ${list.length} projects?`, message: `This also removes ${n} hours and expense entries. It can't be undone.`, confirmText: "Delete", danger: true }))) return;
    await update((d) => {
      d.orders = d.orders.filter((o) => !ids.has(o.id));
      d.workLogs = d.workLogs.filter((w) => !ids.has(w.orderId));
      d.expenses = d.expenses.filter((x) => !ids.has(x.orderId));
    });
    toast(list.length === 1 ? "Project deleted" : `${list.length} projects deleted`);
  };
  const setStatus = (status: Order["status"]) => async (list: Row[]) => {
    const ids = new Set(list.map((r) => r.o.id));
    await update((d) => d.orders.forEach((o) => ids.has(o.id) && (o.status = status)));
    toast(`${list.length} project${list.length === 1 ? "" : "s"} marked ${statusLabel(status).toLowerCase()}`);
  };

  const columns: Col<Row>[] = [
    { key: "no", label: "Project", get: (r) => r.o.no, render: (r) => <b>{r.o.no}</b>, sub: (r) => r.o.material },
    { key: "client", label: "Client", get: (r) => r.client, pick: true },
    { key: "service", label: "Service", get: (r) => r.o.material, hidden: true },
    { key: "site", label: "Site", get: (r) => r.o.site, hidden: true },
    { key: "date", label: "Started", get: (r) => r.o.date, type: "date", hidden: true },
    { key: "target", label: "Target date", get: (r) => r.o.delivery, type: "date", hidden: true },
    { key: "fee", label: "Fee", get: (r) => r.e.value, type: "money", total: true },
    {
      key: "billed", label: "Billed", get: (r) => r.e.revenue, type: "money", total: true,
      render: (r) => (
        <span className="cell-prog">
          <b>{moneyR(r.e.revenue)}</b>
          <span className="mini-prog"><i style={{ width: `${Math.round(r.e.progress * 100)}%` }} /></span>
          <small>{Math.round(r.e.progress * 100)}%</small>
        </span>
      ),
    },
    { key: "received", label: "Received", get: (r) => r.received, type: "money", total: true, hidden: true },
    { key: "cost", label: "Spent", get: (r) => r.e.cost, type: "money", total: true },
    { key: "profit", label: "Expected profit", get: (r) => r.e.projProfit, type: "money", total: true, render: (r) => <b className={r.e.projProfit < 0 ? "neg" : "pos"}>{moneyR(r.e.projProfit)}</b>, sub: (r) => <span className={"pill sm " + VERDICT_CLASS[r.e.verdict]}>{r.e.verdict}</span> },
    { key: "result", label: "Result", get: (r) => r.e.verdict, pick: true, hidden: true, render: (r) => <span className={"pill " + VERDICT_CLASS[r.e.verdict]}>{r.e.verdict}</span> },
    { key: "team", label: "Team", get: (r) => r.team, type: "number", hidden: true, render: (r) => (r.team ? <span className="team-n">{r.team}</span> : <span className="pill p-bad">None</span>) },
    { key: "status", label: "Status", get: (r) => statusLabel(r.o.status), pick: true, render: (r) => <Badge s={r.o.status} /> },
  ];

  return (
    <>
      <PageTop title="Projects" sub="Every job we have taken on: fee, billing, cost and where it stands." action={<button className="btn" onClick={() => open.order()}><Icon name="plus" size={16} /> New project</button>} />
      <DataTable
        id="projects"
        title="Projects"
        rows={rows}
        defaultSort={{ key: "date", dir: -1 }}
        rowKey={(r) => r.o.id}
        columns={columns}
        dateKey="date"
        search={(r) => [r.o.no, r.o.material, r.o.site, r.client].join(" ")}
        views={[
          { key: "all", label: "All", test: () => true },
          { key: "running", label: "Running", test: (r) => running(r.o.status) },
          { key: "pending", label: "Not started", test: (r) => r.o.status === "Pending" },
          { key: "done", label: "Completed", test: (r) => r.o.status === "Completed" },
          { key: "noteam", label: "No team", test: (r) => r.o.status !== "Completed" && r.o.status !== "Cancelled" && !r.team, tone: "warn" },
          { key: "risk", label: "May lose money", test: (r) => r.e.verdict === "May lose money" || r.e.verdict === "Losing money", tone: "bad" },
          { key: "cancelled", label: "Cancelled", test: (r) => r.o.status === "Cancelled" },
        ]}
        onRowClick={(r) => router.push(`/orders/${r.o.id}`)}
        actions={(r) => (
          <>
            <IconBtn icon="invoices" title="New invoice" go onClick={() => open.invoice(undefined, r.o.id)} />
            <IconBtn icon="edit" title="Edit" onClick={() => open.order(r.o.id)} />
            <IconBtn icon="trash" title="Delete" danger onClick={() => del([r])} />
          </>
        )}
        bulk={[
          { label: "Mark in progress", run: setStatus("In Progress") },
          { label: "Mark completed", run: setStatus("Completed") },
          { label: "Delete", danger: true, run: del },
        ]}
        empty={<>No projects yet. <button className="link" onClick={() => open.order()}>Add your first project</button></>}
      />
      {dialog}
    </>
  );
}
