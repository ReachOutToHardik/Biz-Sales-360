"use client";

import { useRouter } from "next/navigation";
import { useMemo } from "react";
import { useDb } from "@/components/DbProvider";
import { useDialogs } from "@/components/Dialogs";
import { DataTable, type Col } from "@/components/DataTable";
import { ask, toast } from "@/components/Notify";
import { IconBtn, PageTop } from "@/components/ui";
import { r2 } from "@/lib/calc";
import { REPORT_STATUS, type WorkLog } from "@/lib/types";
import { PageSkeleton } from "@/components/Skeleton";
import { Icon } from "@/components/icons";

type Row = { w: WorkLog; person: string; role: string; project: string; projectId: string; client: string; cost: number; by: string; time: string };
const BY: Record<string, string> = { team: "Daily report", manager: "Office", auto: "Filled by office" };

/** Every hour the team logged, with what it cost (hours × that person's hourly rate on the day). */
export default function TimesheetsPage() {
  const { db, calc, loaded, update } = useDb();
  const { open, dialog } = useDialogs();
  const router = useRouter();

  const rows: Row[] = useMemo(
    () =>
      db.workLogs.map((w) => {
        const o = db.orders.find((x) => x.id === w.orderId);
        const s = db.staff.find((p) => p.id === w.staffId);
        return {
          w,
          person: s?.name ?? "Former member",
          role: s?.role ?? "",
          project: o?.no ?? "—",
          projectId: o?.id ?? "",
          client: calc.clientName(o?.clientId),
          cost: r2(w.hours * (w.rate || 0)),
          by: BY[w.by ?? ""] ?? "Earlier entry",
          time: w.createdAt ? new Date(w.createdAt).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }) : "",
        };
      }),
    [db, calc],
  );
  if (!loaded) return <PageSkeleton />;

  const del = async (list: Row[]) => {
    if (!(await ask({ title: list.length === 1 ? "Delete this entry?" : `Delete ${list.length} entries?`, message: "Their hours and cost will be removed from the projects.", confirmText: "Delete", danger: true }))) return;
    const ids = new Set(list.map((r) => r.w.id));
    await update((d) => void (d.workLogs = d.workLogs.filter((w) => !ids.has(w.id))));
    toast(list.length === 1 ? "Entry deleted" : `${list.length} entries deleted`);
  };

  const columns: Col<Row>[] = [
    { key: "date", label: "Date", get: (r) => r.w.date, type: "date", sub: (r) => r.time },
    { key: "person", label: "Person", get: (r) => r.person, pick: true, render: (r) => <b>{r.person}</b>, sub: (r) => r.role },
    { key: "project", label: "Project", get: (r) => r.project, pick: true, render: (r) => (r.projectId ? <button className="link" onClick={(e) => { e.stopPropagation(); router.push(`/orders/${r.projectId}`); }}>{r.project}</button> : r.project), sub: (r) => r.client },
    { key: "client", label: "Client", get: (r) => r.client, pick: true, hidden: true },
    { key: "task", label: "Type of work", get: (r) => r.w.task, pick: true },
    { key: "notes", label: "What they did", get: (r) => r.w.notes, render: (r) => <span className="clip2">{r.w.notes || "—"}</span>, width: "30%" },
    { key: "status", label: "Status", get: (r) => (r.w.status ? REPORT_STATUS[r.w.status] : "—"), pick: true, render: (r) => (r.w.status ? <span className={`rep-status rs-${r.w.status}`}>{REPORT_STATUS[r.w.status]}</span> : <span className="muted">—</span>) },
    { key: "by", label: "Entered by", get: (r) => r.by, pick: true, hidden: true },
    { key: "hours", label: "Hours", get: (r) => r.w.hours, type: "number", total: true },
    { key: "rate", label: "Rate / hr", get: (r) => r.w.rate, type: "money", hidden: true },
    { key: "cost", label: "Cost", get: (r) => r.cost, type: "money", total: true },
  ];

  return (
    <>
      <PageTop title="Timesheets" sub="Every hour the team logged and what it cost (hours × hourly rate)." action={<button className="btn ghost" onClick={() => open.worklog()}><Icon name="plus" size={16} /> Add hours</button>} />
      <DataTable
        id="timesheets"
        title="Timesheets"
        rows={rows}
        defaultSort={{ key: "date", dir: -1 }}
        rowKey={(r) => r.w.id}
        columns={columns}
        dateKey="date"
        defaultRange="30"
        search={(r) => [r.person, r.role, r.project, r.client, r.w.task, r.w.notes].join(" ")}
        views={[
          { key: "all", label: "All", test: () => true },
          { key: "done", label: "Done", test: (r) => r.w.status === "done" },
          { key: "progress", label: "In progress", test: (r) => r.w.status === "progress" },
          { key: "blocked", label: "Blocked", test: (r) => r.w.status === "blocked", tone: "warn" },
        ]}
        onRowClick={(r) => open.worklog(r.w.id)}
        actions={(r) => (
          <>
            <IconBtn icon="edit" title="Edit" onClick={() => open.worklog(r.w.id)} />
            <IconBtn icon="trash" title="Delete" danger onClick={() => del([r])} />
          </>
        )}
        bulk={[{ label: "Delete", danger: true, run: del }]}
        empty="No hours logged yet. The team sends them from their daily report."
      />
      {dialog}
    </>
  );
}
