"use client";

import { useMemo } from "react";
import { useDb } from "@/components/DbProvider";
import { useDialogs } from "@/components/Dialogs";
import { DataTable, type Col } from "@/components/DataTable";
import { Icon } from "@/components/icons";
import { ask, toast } from "@/components/Notify";
import { IconBtn, PageTop } from "@/components/ui";
import { money } from "@/lib/calc";
import type { Expense } from "@/lib/types";
import { PageSkeleton } from "@/components/Skeleton";

type Row = { x: Expense; project: string; service: string; client: string; person: string };

/** Costs: everything spent on projects apart from team time (travel, stay, lab, printing, govt fees…). */
export default function CostsPage() {
  const { db, calc, loaded, update } = useDb();
  const { open, dialog } = useDialogs();

  const rows: Row[] = useMemo(
    () =>
      db.expenses.map((x) => {
        const o = db.orders.find((o) => o.id === x.orderId);
        return { x, project: o?.no ?? "—", service: o?.material ?? "", client: calc.clientName(o?.clientId), person: x.staffId ? calc.staffName(x.staffId) : "Shared" };
      }),
    [db, calc],
  );
  if (!loaded) return <PageSkeleton />;

  const del = async (list: Row[]) => {
    const total = list.reduce((s, r) => s + r.x.amount, 0);
    if (!(await ask({ title: list.length === 1 ? "Delete this expense?" : `Delete ${list.length} expenses?`, message: `${money(total)} will be taken off the projects' costs.`, confirmText: "Delete", danger: true }))) return;
    const ids = new Set(list.map((r) => r.x.id));
    await update((d) => void (d.expenses = d.expenses.filter((x) => !ids.has(x.id))));
    toast(list.length === 1 ? "Expense deleted" : `${list.length} expenses deleted`);
  };

  const group = (c: string) =>
    /hotel|travel|food|conveyance/i.test(c) ? "travel" : /drone|dgps|equipment|fuel/i.test(c) ? "field" : /lab/i.test(c) ? "lab" : "office";
  const columns: Col<Row>[] = [
    { key: "date", label: "Date", get: (r) => r.x.date, type: "date" },
    { key: "type", label: "Type", get: (r) => r.x.category, pick: true, render: (r) => <b>{r.x.category}</b>, sub: (r) => r.x.notes },
    { key: "project", label: "Project", get: (r) => r.project, pick: true, sub: (r) => r.service },
    { key: "client", label: "Client", get: (r) => r.client, pick: true },
    { key: "person", label: "Person", get: (r) => r.person, pick: true },
    { key: "notes", label: "Notes", get: (r) => r.x.notes, hidden: true },
    { key: "amount", label: "Amount", get: (r) => r.x.amount, type: "money", total: true },
  ];

  return (
    <>
      <PageTop title="Costs" sub="Everything spent on projects apart from team time." action={<button className="btn" onClick={() => open.expense()}><Icon name="plus" size={16} /> Add expense</button>} />
      <DataTable
        id="costs"
        title="Project expenses"
        rows={rows}
        defaultSort={{ key: "date", dir: -1 }}
        rowKey={(r) => r.x.id}
        columns={columns}
        dateKey="date"
        defaultRange="fy"
        search={(r) => [r.x.category, r.x.notes, r.project, r.service, r.client, r.person].join(" ")}
        views={[
          { key: "all", label: "All", test: () => true },
          { key: "travel", label: "Travel & stay", test: (r) => group(r.x.category) === "travel" },
          { key: "field", label: "Survey & equipment", test: (r) => group(r.x.category) === "field" },
          { key: "lab", label: "Lab", test: (r) => group(r.x.category) === "lab" },
          { key: "office", label: "Printing, fees & other", test: (r) => group(r.x.category) === "office" },
        ]}
        onRowClick={(r) => open.expense(r.x.id)}
        actions={(r) => (
          <>
            <IconBtn icon="edit" title="Edit" onClick={() => open.expense(r.x.id)} />
            <IconBtn icon="trash" title="Delete" danger onClick={() => del([r])} />
          </>
        )}
        bulk={[{ label: "Delete", danger: true, run: del }]}
        empty={<>No expenses yet. <button className="link" onClick={() => open.expense()}>Add an expense</button></>}
      />
      {dialog}
    </>
  );
}
