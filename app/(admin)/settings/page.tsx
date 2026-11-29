"use client";

import { useEffect, useRef, useState } from "react";
import { useDb } from "@/components/DbProvider";
import { Field, PageTop } from "@/components/ui";
import { ask, toast } from "@/components/Notify";
import { invTotal, r2, today, workingDays } from "@/lib/calc";
import { blankDb, normalizeDb, type Settings } from "@/lib/types";
import { PageSkeleton } from "@/components/Skeleton";
import { AppearanceSettings } from "@/components/AppearanceSettings";

function download(name: string, text: string, type: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export default function SettingsPage() {
  const { db, calc, loaded, update, replace } = useDb();
  const [s, setS] = useState<Settings>(db.settings);
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => setS(db.settings), [db.settings]);
  type Tab = "company" | "team" | "time" | "look" | "backup";
  const [tab, setTab] = useState<Tab>("company");
  // Open a tab straight from a link like /settings?tab=team
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("tab");
    if (t === "team") window.location.replace("/people");
    else if (t === "company" || t === "time" || t === "look" || t === "backup") setTab(t);
  }, []);
  const pick = (t: Tab) => {
    setTab(t);
    window.history.replaceState(null, "", t === "company" ? "/settings" : `/settings?tab=${t}`);
  };

  const bind = (k: keyof Settings, type = "text") => ({
    type,
    value: String(s[k] ?? ""),
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setS((p) => ({ ...p, [k]: e.target.value })),
  });

  const saveSettings = async () => {
    const next: Settings = {
      ...s,
      unit: String(s.unit).trim() || "Nos",
      defaultGst: Number(s.defaultGst) || 0,
      creditDays: Number(s.creditDays) || 0,
      nextInv: Math.max(1, Number(s.nextInv) || 1),
      nextOrd: Math.max(1, Number(s.nextOrd) || 1),
      workDays: Math.min(31, Math.max(1, Number(s.workDays) || 26)),
      workHours: Math.min(24, Math.max(1, Number(s.workHours) || 8)),
      weeklyOff: Number(s.weeklyOff),
    };
    await update((d) => void (d.settings = next));
    toast("Settings saved");
  };

  const importJSON = (file?: File) => {
    if (!file) return;
    const r = new FileReader();
    r.onload = async () => {
      try {
        const d = JSON.parse(String(r.result));
        if (!Array.isArray(d.clients) || !Array.isArray(d.invoices)) throw new Error();
        const ok = await ask({
          title: "Restore backup?",
          message: <>All current data will be <b>replaced</b> with the backup file <b>{file.name}</b>.</>,
          confirmText: "Restore",
          danger: true,
        });
        if (!ok) return;
        await replace(normalizeDb(d));
        toast("Backup restored");
      } catch {
        toast("This file is not a valid Biz Sales 360 backup.", "error");
      }
    };
    r.readAsText(file);
    if (fileRef.current) fileRef.current.value = "";
  };

  const exportCSV = (kind: "invoices" | "payments" | "clients" | "orders") => {
    const q = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    let rows: unknown[][] = [];
    if (kind === "invoices")
      rows = [
        ["Invoice", "Date", "Due", "Client", "Service", "Qty", "Rate", "GST %", "Other", "Total", "Received", "Balance", "Paid %", "Status"],
        ...db.invoices.map((i) => [i.no, i.date, i.due, calc.clientName(i.clientId), i.material, i.qty, i.rate, i.gst, i.other || 0,
          invTotal(i), calc.invPaid(i), calc.invBal(i), calc.invPct(i).toFixed(1), calc.invStatus(i)]),
      ];
    if (kind === "payments")
      rows = [
        ["Date", "Client", "Invoice", "Amount", "Mode", "Reference", "Notes"],
        ...db.payments.map((p) => {
          const i = db.invoices.find((x) => x.id === p.invoiceId);
          return [p.date, calc.clientName(i?.clientId), i?.no, p.amount, p.mode, p.ref, p.notes];
        }),
      ];
    if (kind === "clients")
      rows = [
        ["Client", "Contact", "Phone", "GSTIN", "Invoices", "Billed", "Received", "Balance", "Overdue", "Paid %"],
        ...db.clients.map((c) => {
          const st = calc.clientStats(c.id);
          return [c.name, c.contact, c.phone, c.gstin, st.count, st.billed, st.paid, st.bal, st.overdue, st.pct.toFixed(1)];
        }),
      ];
    if (kind === "orders")
      rows = [
        ["Project", "Start date", "Client", "Service", "Site", "Qty", "Rate", "Fee", "Billed Qty", "Status"],
        ...db.orders.map((o) => [o.no, o.date, calc.clientName(o.clientId), o.material, o.site, o.qty, o.rate, r2(o.qty * o.rate), calc.orderInvoicedQty(o), o.status]),
      ];
    download(`BizSales360-${kind}-${today()}.csv`, "﻿" + rows.map((r) => r.map(q).join(",")).join("\r\n"), "text/csv");
  };

  const wipe = async () => {
    const ok = await ask({
      title: "Erase all data?",
      message: "Every client, project, invoice and payment will be deleted. Download a backup first if you may need it.",
      confirmText: "Erase everything",
      danger: true,
      typeToConfirm: "DELETE",
    });
    if (!ok) return;
    await replace(blankDb());
    toast("All data erased");
  };

  if (!loaded) return <PageSkeleton kind="detail" />;

  return (
    <>
      <PageTop title="Settings" />
      <div className="toolbar">
        <div className="tabs">
          {([["company", "Company"], ["time", "Working time"], ["look", "Appearance"], ["backup", "Backup & export"]] as [Tab, string][]).map(([k, l]) => (
            <button key={k} className={tab === k ? "on" : ""} onClick={() => pick(k)}>
              {l}
              {k === "team" && <span className="count">{db.staff.filter((p) => p.active).length}</span>}
            </button>
          ))}
        </div>
      </div>


      {tab === "company" && (
        <div className="panel">
          <h3>Company details <small>Printed on invoices and statements</small></h3>
          <div className="pad grid2">
            <Field label="Company name"><input {...bind("company")} /></Field>
            <Field label="GSTIN"><input {...bind("gstin")} /></Field>
            <Field label="Phone"><input {...bind("phone")} /></Field>
            <Field label="Email"><input {...bind("email")} /></Field>
            <Field label="Address" full>
              <textarea value={s.address} onChange={(e) => setS((p) => ({ ...p, address: e.target.value }))} />
            </Field>
            <Field label="Quantity unit (MT, Tonne, CFT, Brass…)"><input {...bind("unit")} /></Field>
            <Field label="Default GST %"><input {...bind("defaultGst", "number")} /></Field>
            <Field label="Default credit days"><input {...bind("creditDays", "number")} /></Field>
            <Field label="Invoice no. prefix"><input {...bind("invPrefix")} /></Field>
            <Field label="Next invoice number"><input {...bind("nextInv", "number")} /></Field>
            <Field label="Project no. prefix"><input {...bind("ordPrefix")} /></Field>
            <Field label="Next project number"><input {...bind("nextOrd", "number")} /></Field>
          </div>
          <div className="pad" style={{ paddingTop: 0 }}>
            <button className="btn" onClick={saveSettings}>Save</button>
          </div>
        </div>
      )}

      {tab === "look" && <AppearanceSettings />}

      {tab === "time" && (
        <div className="panel">
          <h3>Working time <small>Used to work out hourly cost and to auto-log hours</small></h3>
          <div className="pad grid2">
            <Field label="Working days in a month"><input {...bind("workDays", "number")} min={1} max={31} /></Field>
            <Field label="Working hours in a day"><input {...bind("workHours", "number")} min={1} max={24} step="0.5" /></Field>
            <Field label="Weekly off">
              <select value={String(s.weeklyOff)} onChange={(e) => setS((p) => ({ ...p, weeklyOff: Number(e.target.value) }))}>
                <option value="-1">No weekly off</option>
                {["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"].map((d, i) => <option key={d} value={i}>{d}</option>)}
              </select>
            </Field>
            <div className="calc">
              A person costing <b>₹30,000</b> a month costs <b>₹{(30000 / Math.max(1, (Number(s.workDays) || 26) * (Number(s.workHours) || 8))).toFixed(2)}</b> an hour.
              This month has <b>{(() => { const t = new Date(); const y = t.getFullYear(), m = t.getMonth(); const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; return workingDays(iso(new Date(y, m, 1)), iso(new Date(y, m + 1, 0)), Number(s.weeklyOff)); })()}</b> working days.
            </div>
          </div>
          <div className="pad" style={{ paddingTop: 0 }}>
            <button className="btn" onClick={saveSettings}>Save</button>
          </div>
        </div>
      )}

      {tab === "backup" && (
      <div className="panel">
        <h3>Backup &amp; export</h3>
        <div className="pad">
          <p className="muted" style={{ marginTop: 0 }}>
            Your data is saved online in Supabase, and a full copy is kept there every day. Project documents (POs, reports) are stored there too.
            For extra safety, download a backup now and then and keep it on Google Drive or a pen drive.
          </p>
          <div className="toolbar">
            <button className="btn" onClick={() => download(`BizSales360-backup-${today()}.json`, JSON.stringify(db, null, 1), "application/json")}>
              Download backup
            </button>
            <button className="btn ghost" onClick={() => fileRef.current?.click()}>Restore from backup</button>
            <input ref={fileRef} type="file" accept=".json" style={{ display: "none" }} onChange={(e) => importJSON(e.target.files?.[0])} />
          </div>
          <div className="toolbar">
            <button className="btn ghost" onClick={() => exportCSV("invoices")}>Invoices → Excel (CSV)</button>
            <button className="btn ghost" onClick={() => exportCSV("payments")}>Payments → Excel (CSV)</button>
            <button className="btn ghost" onClick={() => exportCSV("clients")}>Client outstanding → Excel (CSV)</button>
            <button className="btn ghost" onClick={() => exportCSV("orders")}>Projects → Excel (CSV)</button>
          </div>
          <div className="toolbar">
            <button className="btn danger" onClick={wipe}>Erase all data</button>
          </div>
        </div>
      </div>
      )}
    </>
  );
}
