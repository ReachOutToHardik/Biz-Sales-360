"use client";

import { useMemo } from "react";
import { useDb } from "@/components/DbProvider";
import { useDialogs } from "@/components/Dialogs";
import { DataTable, type Col } from "@/components/DataTable";
import { ask, toast } from "@/components/Notify";
import { Badge, IconBtn, PageTop } from "@/components/ui";
import { invoicePdf } from "@/lib/pdf";
import { invTotal, today } from "@/lib/calc";
import type { Invoice } from "@/lib/types";
import { PageSkeleton } from "@/components/Skeleton";

type Row = { i: Invoice; client: string; project: string; total: number; paid: number; bal: number; status: string; late: number };

export default function InvoicesPage() {
  const { db, calc, loaded, update } = useDb();
  const { open, dialog } = useDialogs();

  const rows: Row[] = useMemo(() => {
    const now = today();
    return db.invoices.map((i) => {
      const status = calc.invStatus(i);
      return {
        i,
        client: calc.clientName(i.clientId),
        project: db.orders.find((o) => o.id === i.orderId)?.no ?? "",
        total: invTotal(i),
        paid: calc.invPaid(i),
        bal: Math.max(0, calc.invBal(i)),
        status,
        late: status === "Overdue" && i.due ? Math.round((Date.parse(now) - Date.parse(i.due)) / 864e5) : 0,
      };
    });
  }, [db, calc]);
  if (!loaded) return <PageSkeleton />;

  const del = async (list: Row[]) => {
    const ids = new Set(list.map((r) => r.i.id));
    const n = db.payments.filter((p) => ids.has(p.invoiceId)).length;
    if (!(await ask({ title: list.length === 1 ? `Delete invoice ${list[0].i.no}?` : `Delete ${list.length} invoices?`, message: `${n ? `This also removes ${n} payment record${n === 1 ? "" : "s"}. ` : ""}It can't be undone.`, confirmText: "Delete", danger: true }))) return;
    await update((d) => {
      d.invoices = d.invoices.filter((i) => !ids.has(i.id));
      d.payments = d.payments.filter((p) => !ids.has(p.invoiceId));
    });
    toast(list.length === 1 ? "Invoice deleted" : `${list.length} invoices deleted`);
  };

  const columns: Col<Row>[] = [
    { key: "no", label: "Invoice", get: (r) => r.i.no, render: (r) => <b>{r.i.no}</b>, sub: (r) => r.i.material, width: "28%" },
    { key: "client", label: "Client", get: (r) => r.client, pick: true, sub: (r) => r.project },
    { key: "project", label: "Project", get: (r) => r.project, pick: true, hidden: true },
    { key: "date", label: "Date", get: (r) => r.i.date, type: "date" },
    { key: "due", label: "Due", get: (r) => r.i.due, type: "date", sub: (r) => (r.late ? <span className="late">{r.late} days late</span> : null) },
    { key: "taxable", label: "Before GST", get: (r) => r.i.qty * r.i.rate, type: "money", total: true, hidden: true },
    { key: "total", label: "Amount", get: (r) => r.total, type: "money", total: true },
    { key: "paid", label: "Received", get: (r) => r.paid, type: "money", total: true },
    { key: "bal", label: "Balance", get: (r) => r.bal, type: "money", total: true, render: (r) => (r.bal > 0.5 ? <b>{r.bal.toLocaleString("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 })}</b> : <span className="muted">—</span>) },
    { key: "late", label: "Days late", get: (r) => r.late, type: "number", hidden: true },
    { key: "ref", label: "Client PO / WO", get: (r) => r.i.vehicle, hidden: true },
    { key: "status", label: "Status", get: (r) => r.status, pick: true, render: (r) => <Badge s={r.status} /> },
  ];

  return (
    <>
      <PageTop title="Invoices" sub="Everything we have billed, what came in and what is still due." action={<button className="btn" onClick={() => open.invoice()}>+ New invoice</button>} />
      <DataTable
        id="invoices"
        title="Invoices"
        rows={rows}
        defaultSort={{ key: "date", dir: -1 }}
        rowKey={(r) => r.i.id}
        columns={columns}
        dateKey="date"
        search={(r) => [r.i.no, r.client, r.project, r.i.material, r.i.vehicle].join(" ")}
        views={[
          { key: "all", label: "All", test: () => true },
          { key: "open", label: "Unpaid", test: (r) => r.bal > 0.5 },
          { key: "overdue", label: "Overdue", test: (r) => r.status === "Overdue", tone: "bad" },
          { key: "partial", label: "Part paid", test: (r) => r.status === "Partial" },
          { key: "paid", label: "Paid", test: (r) => r.status === "Paid" },
        ]}
        onRowClick={(r) => open.invoice(r.i.id)}
        actions={(r) => (
          <>
            {r.bal > 0.5 && <IconBtn icon="payments" title="Record payment" go onClick={() => open.payment(undefined, r.i.id)} />}
            <IconBtn icon="download" title="Invoice PDF" onClick={() => invoicePdf(db, calc, r.i.id)} />
            <IconBtn icon="trash" title="Delete" danger onClick={() => del([r])} />
          </>
        )}
        bulk={[
          { label: "Download PDFs", run: async (list) => { for (const r of list) await invoicePdf(db, calc, r.i.id); } },
          { label: "Delete", danger: true, run: del },
        ]}
        empty={<>No invoices yet. <button className="link" onClick={() => open.invoice()}>Create your first invoice</button></>}
      />
      {dialog}
    </>
  );
}
