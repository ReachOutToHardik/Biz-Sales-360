"use client";

import { useState } from "react";
import { ImportDoc } from "./ImportDoc";
import { toast } from "./Notify";
import type { PortalData } from "./Portal";
import { Field, Modal } from "./ui";
import { clientNameFrom, matchClient, notesFrom, type Extracted } from "@/lib/docparse";
import { uploadDoc } from "@/lib/docstore";
import { today } from "@/lib/calc";
import { DateInput } from "./DateInput";

type NewClient = { name: string; contact: string; phone: string; email: string; gstin: string; city: string; address: string };
const emptyClient: NewClient = { name: "", contact: "", phone: "", email: "", gstin: "", city: "", address: "" };

/** Project manager: start a new project, by hand or from the client's PO (read for free in the browser). */
export function NewProjectPm({ data, onClose, send, onCreated }: { data: PortalData; onClose: () => void; send: (b: Record<string, unknown>) => Promise<PortalData | false>; onCreated: (id: string) => void }) {
  const clients = data.clients ?? [];
  const staff = data.staff ?? [];
  const [clientId, setClientId] = useState("");
  const [nc, setNc] = useState<NewClient>(emptyClient);
  const [f, setF] = useState({ service: "", site: "", date: today(), target: "", fee: "", notes: "" });
  const [team, setTeam] = useState<string[]>([]);
  const [doc, setDoc] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

  const fromDoc = (x: Extracted, file: File) => {
    setDoc(file);
    const match = matchClient(x, clients);
    if (match) setClientId(match.id);
    else if (x.client.name) {
      setClientId("__new");
      setNc({ name: clientNameFrom(x), contact: x.client.contact, phone: x.client.phone, email: x.client.email, gstin: x.client.gstin, city: x.client.city, address: x.client.address });
    }
    setF((p) => ({
      service: x.service || p.service,
      site: x.site || p.site,
      date: x.refDate || p.date,
      target: x.target || p.target,
      fee: x.fee ? String(x.fee) : p.fee,
      notes: [notesFrom(x, file.name), p.notes].filter(Boolean).join("\n\n"),
    }));
  };

  const save = async () => {
    if (!clientId) return toast("Pick the client (or choose “New client”)", "error");
    if (clientId === "__new" && !nc.name.trim()) return toast("Type the new client's name", "error");
    if (!f.service.trim()) return toast("Say what the project is", "error");
    setSaving(true);
    try {
      const out = await send({
        action: "createProject",
        project: { ...(clientId === "__new" ? { newClient: nc } : { clientId }), service: f.service, site: f.site, date: f.date, target: f.target, fee: Number(f.fee) || 0, notes: f.notes, team },
      });
      if (!out || !out.created) return;
      let saved = false;
      if (doc) {
        try { await uploadDoc(out.created, doc); saved = true; } catch (e) { toast(`Project created, but the document didn't upload: ${(e as Error).message}`, "error"); }
      }
      if (!doc || saved) toast(saved ? "Project created, document saved with it" : "Project created");
      onCreated(out.created);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title="New project"
      onClose={onClose}
      wide
      footer={<><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn" disabled={saving} onClick={save}>{saving ? "Saving…" : "Create project"}</button></>}
    >
      <ImportDoc us={data.us ?? { name: data.settings.company }} onRead={fromDoc} />
      <div className="grid2">
        <Field label="Client" req full>
          <select value={clientId} onChange={(e) => { setClientId(e.target.value); if (e.target.value === "__new" && !nc.name) setNc(emptyClient); }}>
            <option value="">— Select client —</option>
            <option value="__new">{clientId === "__new" && nc.name ? `+ New client: ${nc.name}` : "+ New client…"}</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
        {clientId === "__new" && (
          <div className="newclient full">
            <b>New client</b>
            <div className="grid2">
              <Field label="Name" req full><input value={nc.name} onChange={(e) => setNc({ ...nc, name: e.target.value })} /></Field>
              <Field label="Contact person"><input value={nc.contact} onChange={(e) => setNc({ ...nc, contact: e.target.value })} /></Field>
              <Field label="Phone"><input value={nc.phone} onChange={(e) => setNc({ ...nc, phone: e.target.value })} /></Field>
              <Field label="Email"><input value={nc.email} onChange={(e) => setNc({ ...nc, email: e.target.value })} /></Field>
              <Field label="GSTIN"><input value={nc.gstin} onChange={(e) => setNc({ ...nc, gstin: e.target.value })} /></Field>
              <Field label="Address" full><input value={nc.address} onChange={(e) => setNc({ ...nc, address: e.target.value })} /></Field>
            </div>
          </div>
        )}
        <Field label="Service / scope of work" req full><input value={f.service} onChange={set("service")} placeholder="e.g. Final Mine Closure Plan (FMCP) – Limestone" /></Field>
        <Field label="Site / mine"><input value={f.site} onChange={set("site")} /></Field>
        <Field label="Fee before GST (₹)"><input type="number" step="any" value={f.fee} onChange={set("fee")} placeholder="From the PO" /></Field>
        <Field label="Start date"><DateInput value={f.date} clearable={false} onChange={set("date")} /></Field>
        <Field label="Target date"><DateInput value={f.target} onChange={set("target")} /></Field>
        <Field label="Notes (client PO, payment terms, scope)" full><textarea rows={5} value={f.notes} onChange={set("notes")} /></Field>
        <Field label={`Team (${team.length} picked)`} full>
          <div className="team-picks">
            {staff.map((p) => (
              <label key={p.id} className={"tp" + (team.includes(p.id) ? " on" : "")}>
                <input type="checkbox" checked={team.includes(p.id)} onChange={() => setTeam((t) => (t.includes(p.id) ? t.filter((x) => x !== p.id) : [...t, p.id]))} />
                <span><b>{p.name}</b><small>{p.role}</small></span>
              </label>
            ))}
          </div>
        </Field>
      </div>
    </Modal>
  );
}
