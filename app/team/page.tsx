"use client";

import { useState } from "react";
import AuthGate from "@/components/AuthGate";
import { Icon } from "@/components/icons";
import { ask } from "@/components/Notify";
import { PortalShell, usePortal, type PortalLog } from "@/components/Portal";
import { fmtDate, shiftDay, today, weekStart } from "@/lib/calc";
import { REPORT_STATUS, REPORT_TASKS } from "@/lib/types";
import { PageSkeleton } from "@/components/Skeleton";
import { DateInput } from "@/components/DateInput";

const QUICK_HOURS = [1, 2, 4, 8];
const BACKDATE_DAYS = 14;
type Status = "done" | "progress" | "blocked";

export default function TeamScreen() {
  return <AuthGate role="team">{() => <DailyReport />}</AuthGate>;
}

/** A team member's daily work report: pick an order, say what you did, how long, and where it stands. */
function DailyReport() {
  const { data, send } = usePortal();
  const [day, setDay] = useState(today());
  const [openOrder, setOpenOrder] = useState("");
  const [editing, setEditing] = useState<PortalLog | null>(null);
  const [task, setTask] = useState("");
  const [notes, setNotes] = useState("");
  const [hours, setHours] = useState("");
  const [status, setStatus] = useState<Status>("progress");
  const [saving, setSaving] = useState(false);

  if (!data) return <div className="portal-boot"><PageSkeleton kind="portal" /></div>;
  const { me, orders, logs, settings } = data;
  const isToday = day === today();
  const minDay = shiftDay(today(), -BACKDATE_DAYS);
  const dayLogs = logs.filter((w) => w.date === day).sort((a, b) => (a.createdAt || "").localeCompare(b.createdAt || ""));
  const dayHours = dayLogs.reduce((s, w) => s + w.hours, 0);
  const target = settings.workHours || 8;
  const wk = weekStart(day);
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = shiftDay(wk, i);
    return { d, h: logs.filter((w) => w.date === d).reduce((s, w) => s + w.hours, 0) };
  });
  const orderLabel = (id: string) => {
    const o = orders.find((x) => x.id === id);
    return o ? `${o.no} · ${o.material}` : "Project no longer assigned";
  };

  const start = (orderId: string, log?: PortalLog) => {
    setOpenOrder(orderId);
    setEditing(log ?? null);
    setTask(log?.task ?? "");
    setNotes(log?.notes ?? "");
    setHours(log ? String(log.hours) : "");
    setStatus(log?.status ?? "progress");
  };
  const cancel = () => {
    setOpenOrder("");
    setEditing(null);
  };
  const save = async () => {
    setSaving(true);
    const ok = await send({ action: editing ? "editLog" : "addLog", id: editing?.id, orderId: openOrder, date: day, hours: Number(hours), task, notes, status });
    setSaving(false);
    if (ok) cancel();
  };
  const remove = async (w: PortalLog) => {
    if (await ask({ title: "Delete this entry?", message: `${w.hours} h · ${w.task || "work"} on ${orderLabel(w.orderId)}`, confirmText: "Delete", danger: true }))
      await send({ action: "deleteLog", id: w.id });
  };

  const form = (
    <div className="mw-form" onClick={(e) => e.stopPropagation()}>
      <div className="row2">
        <div>
          <label>Task</label>
          <input list="report-tasks" value={task} onChange={(e) => setTask(e.target.value)} placeholder="Pick or type, e.g. Site visit" maxLength={60} />
          <datalist id="report-tasks">{REPORT_TASKS.map((t) => <option key={t} value={t} />)}</datalist>
        </div>
        <div>
          <label>Status</label>
          <div className="seg small">
            {(Object.keys(REPORT_STATUS) as Status[]).map((s) => (
              <button key={s} type="button" className={`s-${s}` + (status === s ? " on" : "")} onClick={() => setStatus(s)}>{REPORT_STATUS[s]}</button>
            ))}
          </div>
        </div>
      </div>
      <label>What did you do?</label>
      <textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. Checked lease boundary pillars with DGPS at Kotda" rows={3} maxLength={1000} />
      <label>Hours</label>
      <div className="mw-hours">
        {QUICK_HOURS.map((h) => (
          <button key={h} type="button" className={"chip2" + (Number(hours) === h ? " on" : "")} onClick={() => setHours(String(h))}>{h} h</button>
        ))}
        <input type="number" min="0.5" max="24" step="0.5" value={hours} onChange={(e) => setHours(e.target.value)} placeholder="Other" />
      </div>
      <div className="mw-actions">
        <button className="btn ghost" onClick={cancel}>Cancel</button>
        <button className="btn" onClick={save} disabled={saving}><Icon name="check" size={16} /> {saving ? "Saving…" : editing ? "Update" : "Save"}</button>
      </div>
    </div>
  );

  return (
    <PortalShell title="Daily work report" sub={settings.company} name={me.name}>
      <div className="top">
        <div>
          <h2>Hi {me.name.split(" ")[0]}</h2>
          <p>{me.role} · {isToday ? "Today" : fmtDate(day)}</p>
        </div>
        <div className="daynav">
          <button className="icon-btn" aria-label="Previous day" disabled={day <= minDay} onClick={() => setDay(shiftDay(day, -1))}><Icon name="chevronL" /></button>
          <DateInput value={day} min={minDay} max={today()} clearable={false} onChange={(e) => e.target.value && setDay(e.target.value)} />
          <button className="icon-btn" aria-label="Next day" disabled={isToday} onClick={() => setDay(shiftDay(day, 1))}><Icon name="chevronR" /></button>
          {!isToday && <button className="btn ghost sm" onClick={() => setDay(today())}>Today</button>}
        </div>
      </div>

      <div className="mw-summary">
        <div>
          <span className="k">{isToday ? "Today" : fmtDate(day)}</span>
          <span className="v">{dayHours} <small>of {target} h</small></span>
          <span className="mw-bar"><i style={{ width: `${Math.min(100, (dayHours / target) * 100)}%` }} /></span>
        </div>
        <div className="mw-week">
          {week.map(({ d, h }) => (
            <button key={d} className={"mw-dayc" + (d === day ? " on" : "") + (d > today() || d < minDay ? " future" : "")} disabled={d > today() || d < minDay} onClick={() => setDay(d)}>
              <span>{new Date(d + "T00:00:00").toLocaleDateString("en-IN", { weekday: "short" })}</span>
              <b>{h ? `${h}h` : "—"}</b>
            </button>
          ))}
        </div>
      </div>

      <h3 className="mw-h">My projects</h3>
      {orders.length === 0 ? (
        <div className="note">No projects assigned to you yet. Your project manager adds you to them.</div>
      ) : (
        <div className="mw-orders">
          {orders.map((o) => {
            const mine = dayLogs.filter((w) => w.orderId === o.id).reduce((s, w) => s + w.hours, 0);
            const isOpen = openOrder === o.id && !editing;
            return (
              <div key={o.id} className={"mw-order" + (isOpen ? " open" : "")} onClick={() => !isOpen && start(o.id)}>
                <div className="mw-order-top">
                  <div style={{ minWidth: 0 }}>
                    <b>{o.no}</b>
                    <div className="mw-mat">{o.material}</div>
                    <div className="muted">{o.client}{o.site ? ` · ${o.site}` : ""}</div>
                  </div>
                  {mine > 0 && !isOpen ? <span className="pill p-ok">{mine} h</span> : !isOpen && <span className="btn sm">Add report</span>}
                </div>
                {isOpen && form}
              </div>
            );
          })}
        </div>
      )}

      <h3 className="mw-h">{isToday ? "Today's report" : `Report for ${fmtDate(day)}`}</h3>
      <div className="panel">
        {dayLogs.length === 0 ? (
          <div className="empty">Nothing reported{isToday ? " yet today" : " for this day"}. Pick a project above.</div>
        ) : (
          <div className="list">
            {dayLogs.map((w) =>
              editing?.id === w.id ? (
                <div key={w.id} className="li" style={{ display: "block" }}>
                  <b>{orderLabel(w.orderId)}</b>
                  {form}
                </div>
              ) : (
                <div key={w.id} className="li">
                  <span className="li-main">
                    <span className="li-title"><span className="rep-task">{w.task || "Work"}</span> · {orderLabel(w.orderId)}</span>
                    <span className="li-sub" title={w.notes}>{w.notes || "—"}</span>
                  </span>
                  {w.status && <span className={`rep-status rs-${w.status}`}>{REPORT_STATUS[w.status]}</span>}
                  <b className="li-amt">{w.hours} h</b>
                  {w.by === "team" ? (
                    <span className="mw-row-actions">
                      <button className="icon-btn" title="Edit" onClick={() => start(w.orderId, w)}><Icon name="edit" /></button>
                      <button className="icon-btn del" title="Delete" onClick={() => remove(w)}><Icon name="trash" /></button>
                    </span>
                  ) : (
                    <span className="pill p-none" title="Entered by the office">Office</span>
                  )}
                </div>
              ),
            )}
          </div>
        )}
      </div>
    </PortalShell>
  );
}
