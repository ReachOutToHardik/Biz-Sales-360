"use client";

import { useMemo } from "react";
import { useDb } from "@/components/DbProvider";
import { useDialogs } from "@/components/Dialogs";
import { DataTable, type Col } from "@/components/DataTable";
import { ask, toast } from "@/components/Notify";
import { IconBtn, PageTop } from "@/components/ui";
import { money } from "@/lib/calc";
import type { Payment } from "@/lib/types";
import { PageSkeleton } from "@/components/Skeleton";
import { Icon } from "@/components/icons";

type Row = { p: Payment; client: string; clientId: string; inv: string; project: string; tds: boolean };

export default function PaymentsPage() {
  const { db, calc, loaded, update } = useDb();
  const { open, dialog } = useDialogs();

  const rows: Row[] = useMemo(
    () =>
      db.payments.map((p) => {
        const i = db.invoices.find((x) => x.id === p.invoiceId);
        return { p, client: calc.clientName(i?.clientId), clientId: i?.clientId ?? "", inv: i?.no ?? "—", project: db.orders.find((o) => o.id === i?.orderId)?.no ?? "", tds: /tds/i.test(p.mode) };
      }),
    [db, calc],
  );
  if (!loaded) return <PageSkeleton />;

  const del = async (list: Row[]) => {
    const total = list.reduce((s, r) => s + (Number(r.p.amount) || 0), 0);
    if (!(await ask({ title: list.length === 1 ? "Delete this payment?" : `Delete ${list.length} payments?`, message: `${money(total)} will be removed and the invoice balances will go up.`, confirmText: "Delete", danger: true }))) return;
    const ids = new Set(list.map((r) => r.p.id));
    await update((d) => void (d.payments = d.payments.filter((p) => !ids.has(p.id))));
    toast(list.length === 1 ? "Payment deleted" : `${list.length} payments deleted`);
  };

  const columns: Col<Row>[] = [
    { key: "date", label: "Date", get: (r) => r.p.date, type: "date" },
    { key: "client", label: "Client", get: (r) => r.client, pick: true, render: (r) => <b>{r.client}</b>, sub: (r) => `${r.inv}${r.project ? " · " + r.project : ""}` },
    { key: "inv", label: "Invoice", get: (r) => r.inv, hidden: true },
    { key: "project", label: "Project", get: (r) => r.project, pick: true, hidden: true },
    { key: "mode", label: "Mode", get: (r) => r.p.mode, pick: true, render: (r) => <span className={"pill " + (r.tds ? "p-warn" : "p-none")}>{r.p.mode}</span> },
    { key: "ref", label: "Reference", get: (r) => r.p.ref },
    { key: "notes", label: "Notes", get: (r) => r.p.notes, hidden: true },
    { key: "amount", label: "Amount", get: (r) => Number(r.p.amount) || 0, type: "money", total: true },
  ];

  return (
    <>
      <PageTop title="Payments" sub="Money received against invoices, including TDS the client deducted." action={<button className="btn" onClick={() => open.payment()}><Icon name="plus" size={16} /> Record payment</button>} />
      <DataTable
        id="payments"
        title="Payments received"
        rows={rows}
        defaultSort={{ key: "date", dir: -1 }}
        rowKey={(r) => r.p.id}
        columns={columns}
        dateKey="date"
        search={(r) => [r.client, r.inv, r.project, r.p.mode, r.p.ref, r.p.notes].join(" ")}
        views={[
          { key: "all", label: "All", test: () => true },
          { key: "bank", label: "Bank & cash", test: (r) => !r.tds },
          { key: "tds", label: "TDS deducted", test: (r) => r.tds },
        ]}
        onRowClick={(r) => open.payment(r.p.id)}
        actions={(r) => (
          <>
            <IconBtn icon="edit" title="Edit" onClick={() => open.payment(r.p.id)} />
            <IconBtn icon="trash" title="Delete" danger onClick={() => del([r])} />
          </>
        )}
        bulk={[{ label: "Delete", danger: true, run: del }]}
        empty={<>No payments yet. <button className="link" onClick={() => open.payment()}>Record a payment</button></>}
      />
      {dialog}
    </>
  );
}
