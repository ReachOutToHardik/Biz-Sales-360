"use client";

import { useRouter } from "next/navigation";
import { useMemo } from "react";
import { useDb } from "@/components/DbProvider";
import { useDialogs } from "@/components/Dialogs";
import { DataTable, type Col } from "@/components/DataTable";
import { ask, toast } from "@/components/Notify";
import { IconBtn, PageTop } from "@/components/ui";
import { moneyR } from "@/lib/calc";
import { statementPdf } from "@/lib/pdf";
import type { Client } from "@/lib/types";
import { PageSkeleton } from "@/components/Skeleton";
import { Icon } from "@/components/icons";

type Row = { c: Client; st: { count: number; billed: number; paid: number; bal: number; overdue: number; pct: number }; projects: number; running: number; last: string };

export default function ClientsPage() {
  const { db, calc, loaded, update } = useDb();
  const { open, dialog } = useDialogs();
  const router = useRouter();

  const rows: Row[] = useMemo(
    () =>
      db.clients.map((c) => {
        const orders = db.orders.filter((o) => o.clientId === c.id);
        const dates = [...db.invoices.filter((i) => i.clientId === c.id).map((i) => i.date), ...orders.map((o) => o.date)].sort();
        return {
          c,
          st: calc.clientStats(c.id),
          projects: orders.length,
          running: orders.filter((o) => o.status === "In Progress" || o.status === "Submitted" || o.status === "Pending").length,
          last: dates[dates.length - 1] ?? "",
        };
      }),
    [db, calc],
  );
  if (!loaded) return <PageSkeleton />;

  const del = async (list: Row[]) => {
    const busy = list.filter(({ c }) => db.invoices.some((i) => i.clientId === c.id) || db.orders.some((o) => o.clientId === c.id));
    if (busy.length) return toast(`${busy.map((r) => r.c.name).join(", ")} ${busy.length === 1 ? "has" : "have"} projects or invoices. Delete those first.`, "error");
    if (!(await ask({ title: list.length === 1 ? `Delete ${list[0].c.name}?` : `Delete ${list.length} clients?`, message: "This can't be undone.", confirmText: "Delete", danger: true }))) return;
    const ids = new Set(list.map((r) => r.c.id));
    await update((d) => void (d.clients = d.clients.filter((c) => !ids.has(c.id))));
    toast(list.length === 1 ? "Client deleted" : `${list.length} clients deleted`);
  };

  const health = (r: Row) => (r.st.billed === 0 ? "No invoices" : r.st.overdue > 0.5 ? "Overdue" : r.st.bal > 0.5 ? "On track" : "Settled");
  const columns: Col<Row>[] = [
    { key: "name", label: "Client", get: (r) => r.c.name, render: (r) => <b>{r.c.name}</b>, sub: (r) => [r.c.city, r.c.gstin].filter(Boolean).join(" · "), width: "26%" },
    { key: "contact", label: "Contact", get: (r) => r.c.contact, sub: (r) => r.c.phone },
    { key: "phone", label: "Phone", get: (r) => r.c.phone, hidden: true },
    { key: "email", label: "Email", get: (r) => r.c.email, hidden: true },
    { key: "gstin", label: "GSTIN", get: (r) => r.c.gstin, hidden: true },
    { key: "city", label: "City", get: (r) => r.c.city, pick: true, hidden: true },
    { key: "projects", label: "Projects", get: (r) => r.projects, type: "number", render: (r) => <span>{r.projects}{r.running ? <small className="muted"> · {r.running} open</small> : null}</span> },
    { key: "billed", label: "Billed", get: (r) => r.st.billed, type: "money", total: true },
    { key: "paid", label: "Received", get: (r) => r.st.paid, type: "money", total: true, hidden: true },
    { key: "bal", label: "Outstanding", get: (r) => Math.max(0, r.st.bal), type: "money", total: true },
    { key: "overdue", label: "Overdue", get: (r) => r.st.overdue, type: "money", total: true, render: (r) => (r.st.overdue > 0.5 ? <b className="neg">{moneyR(r.st.overdue)}</b> : <span className="muted">—</span>) },
    {
      key: "pct", label: "Collected", get: (r) => Math.round(r.st.pct), type: "number",
      render: (r) => (r.st.billed ? <span className="cell-prog"><span className="mini-prog"><i style={{ width: `${r.st.pct}%` }} /></span><small>{Math.round(r.st.pct)}%</small></span> : <span className="muted">—</span>),
    },
    { key: "health", label: "Status", get: health, pick: true, render: (r) => { const h = health(r); return <span className={"pill " + (h === "Overdue" ? "p-bad" : h === "On track" ? "p-warn" : h === "Settled" ? "p-ok" : "p-none")}>{h}</span>; } },
    { key: "credit", label: "Credit days", get: (r) => r.c.creditDays, type: "number", hidden: true },
    { key: "last", label: "Last activity", get: (r) => r.last, type: "date", hidden: true },
  ];

  return (
    <>
      <PageTop title="Clients" sub="Who we work for, what they owe, and how they pay." action={<button className="btn" onClick={() => open.client()}><Icon name="plus" size={16} /> Add client</button>} />
      <DataTable
        id="clients"
        title="Clients"
        rows={rows}
        defaultSort={{ key: "bal", dir: -1 }}
        rowKey={(r) => r.c.id}
        columns={columns}
        search={(r) => [r.c.name, r.c.contact, r.c.phone, r.c.email, r.c.gstin, r.c.city].join(" ")}
        views={[
          { key: "all", label: "All", test: () => true },
          { key: "dues", label: "With dues", test: (r) => r.st.bal > 0.5 },
          { key: "overdue", label: "Overdue", test: (r) => r.st.overdue > 0.5, tone: "bad" },
          { key: "active", label: "Open projects", test: (r) => r.running > 0 },
          { key: "settled", label: "Settled", test: (r) => r.st.billed > 0 && r.st.bal <= 0.5 },
        ]}
        onRowClick={(r) => router.push(`/clients/${r.c.id}`)}
        actions={(r) => (
          <>
            <IconBtn icon="download" title="Statement PDF" onClick={() => statementPdf(db, calc, r.c.id)} />
            <IconBtn icon="edit" title="Edit" onClick={() => open.client(r.c.id)} />
            <IconBtn icon="trash" title="Delete" danger onClick={() => del([r])} />
          </>
        )}
        bulk={[
          { label: "Statement PDFs", run: async (list) => { for (const r of list) await statementPdf(db, calc, r.c.id); } },
          { label: "Delete", danger: true, run: del },
        ]}
        empty={<>No clients yet. <button className="link" onClick={() => open.client()}>Add your first client</button></>}
      />
      {dialog}
    </>
  );
}
