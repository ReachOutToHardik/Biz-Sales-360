"use client";

import { useState } from "react";
import { useDb } from "./DbProvider";
import { ImportDoc } from "./ImportDoc";
import { clientNameFrom, matchClient, notesFrom, type Extracted } from "@/lib/docparse";
import { uploadDoc } from "@/lib/docstore";
import { Field, Modal, statusLabel } from "./ui";
import { ask, toast } from "./Notify";
import { addDays, fmtDate, hourlyFromMonthly, invBase, invTax, invTotal, money, pad, r2, today, uid, workingDays } from "@/lib/calc";
import { EXPENSE_TYPES, ORDER_STATUSES, PAYMENT_MODES, STAFF_ROLES, type Client, type Expense, type Invoice, type Order, type Payment, type Staff, type WorkLog } from "@/lib/types";
import { DateInput } from "./DateInput";
import { PickOrType } from "./PickOrType";

type Close = () => void;

/** Small helper: a record of string form values plus a setter per field. */
function useForm<T extends Record<string, unknown>>(init: T) {
  const [v, setV] = useState<T>(init);
  const set = <K extends keyof T>(k: K, val: T[K]) => setV((p) => ({ ...p, [k]: val }));
  const bind = (k: keyof T) => ({
    value: (v[k] ?? "") as string | number,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => set(k, e.target.value as T[keyof T]),
  });
  return { v, set, setV, bind };
}

function checkRequired(fields: [unknown, string][]) {
  for (const [val, label] of fields) {
    if (val === undefined || val === null || String(val).trim() === "") {
      toast(label + " is required", "error");
      return false;
    }
  }
  return true;
}

function Footer({ onClose, onSave }: { onClose: Close; onSave: () => void }) {
  return (
    <>
      <button className="btn ghost" onClick={onClose}>
        Cancel
      </button>
      <button className="btn" onClick={onSave}>
        Save
      </button>
    </>
  );
}

function useClientOptions() {
  const { db } = useDb();
  return [...db.clients].sort((a, b) => a.name.localeCompare(b.name));
}

/* ---------------- Client ---------------- */
export function ClientForm({ client, onClose }: { client?: Client; onClose: Close }) {
  const { db, update } = useDb();
  const { v, bind } = useForm({
    name: client?.name ?? "",
    contact: client?.contact ?? "",
    phone: client?.phone ?? "",
    email: client?.email ?? "",
    gstin: client?.gstin ?? "",
    city: client?.city ?? "",
    creditDays: String(client?.creditDays ?? db.settings.creditDays),
    address: client?.address ?? "",
  });
  const save = async () => {
    if (!checkRequired([[v.name, "Client name"]])) return;
    const data = { ...v, name: v.name.trim(), creditDays: Number(v.creditDays) || 0 };
    await update((d) => {
      if (client) Object.assign(d.clients.find((c) => c.id === client.id)!, data);
      else d.clients.push({ id: uid(), ...data });
    });
    onClose();
  };
  return (
    <Modal title={client ? "Edit Client" : "Add Client"} onClose={onClose} footer={<Footer onClose={onClose} onSave={save} />}>
      <div className="grid2">
        <Field label="Client / Company name" req full>
          <input autoFocus {...bind("name")} />
        </Field>
        <Field label="Contact person"><input {...bind("contact")} /></Field>
        <Field label="Phone"><input {...bind("phone")} /></Field>
        <Field label="Email"><input type="email" {...bind("email")} /></Field>
        <Field label="GSTIN"><input {...bind("gstin")} /></Field>
        <Field label="City / State"><input {...bind("city")} /></Field>
        <Field label="Credit days"><input type="number" {...bind("creditDays")} /></Field>
        <Field label="Address" full><textarea {...bind("address")} /></Field>
      </div>
    </Modal>
  );
}

/* ---------------- Order ---------------- */
export function OrderForm({ order, onClose }: { order?: Order; onClose: Close }) {
  const { db, update } = useDb();
  const clients = useClientOptions();
  const unit = db.settings.unit;
  const { v, bind, setV } = useForm({
    no: order?.no ?? db.settings.ordPrefix + pad(db.settings.nextOrd),
    date: order?.date ?? today(),
    clientId: order?.clientId ?? "",
    material: order?.material ?? "",
    site: order?.site ?? "",
    qty: String(order?.qty ?? ""),
    rate: String(order?.rate ?? ""),
    status: order?.status ?? "Pending",
    delivery: order?.delivery ?? "",
    notes: order?.notes ?? "",
  });
  const [doc, setDoc] = useState<File | null>(null);
  const [newClient, setNewClient] = useState<Omit<Client, "id"> | null>(null);
  const [saving, setSaving] = useState(false);

  const fromDoc = (x: Extracted, file: File) => {
    setDoc(file);
    const match = matchClient(x, db.clients);
    if (!match && x.client.name) setNewClient({ name: clientNameFrom(x), contact: x.client.contact, phone: x.client.phone, email: x.client.email, gstin: x.client.gstin, city: x.client.city, address: x.client.address, creditDays: db.settings.creditDays });
    else setNewClient(null);
    setV((p) => ({
      ...p,
      clientId: match ? match.id : x.client.name ? "__new" : p.clientId,
      material: x.service || p.material,
      site: x.site || p.site,
      date: x.refDate || p.date,
      delivery: x.target || p.delivery,
      qty: x.fee ? "1" : p.qty,
      rate: x.fee ? String(x.fee) : p.rate,
      notes: [notesFrom(x, file.name), p.notes].filter(Boolean).join("\n\n"),
    }));
  };

  const save = async () => {
    if (!checkRequired([[v.no, "Project no."], [v.date, "Start date"], [v.clientId, "Client"], [v.material, "Service"], [v.qty, "Quantity"], [v.rate, "Rate"]])) return;
    if (v.clientId === "__new" && !newClient?.name.trim()) return toast("Client name is required", "error");
    setSaving(true);
    const id = order?.id ?? uid();
    const clientId = v.clientId === "__new" ? uid() : v.clientId;
    const data = { ...v, clientId, qty: Number(v.qty) || 0, rate: Number(v.rate) || 0, status: v.status as Order["status"] };
    try {
      await update((d) => {
        if (v.clientId === "__new" && newClient) d.clients.push({ id: clientId, ...newClient, name: newClient.name.trim() });
        if (order) Object.assign(d.orders.find((o) => o.id === order.id)!, data);
        else {
          d.orders.push({ id, ...data });
          d.settings.nextOrd++;
        }
      });
      if (doc) {
        try {
          await uploadDoc(id, doc);
          toast(order ? "Saved, and the document is attached" : "Project created, document saved with it");
        } catch (e) {
          toast(`Project saved, but the document didn't upload: ${(e as Error).message}`, "error");
        }
      }
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={order ? "Edit project" : "New project"} onClose={onClose} footer={<><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn" disabled={saving} onClick={save}>{saving ? "Saving…" : "Save"}</button></>}>
      {!order && <ImportDoc us={{ name: db.settings.company, gstin: db.settings.gstin, phone: db.settings.phone, email: db.settings.email }} onRead={fromDoc} />}
      <div className="grid2">
        <Field label="Project no." req><input {...bind("no")} /></Field>
        <Field label="Start date" req><DateInput {...bind("date")} clearable={false} /></Field>
        <Field label="Client" req full>
          <select {...bind("clientId")}>
            <option value="">— Select client —</option>
            {newClient && <option value="__new">+ New client: {newClient.name}</option>}
            {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
        {v.clientId === "__new" && newClient && (
          <div className="newclient full">
            <b>New client from the document</b>
            <div className="grid2">
              <Field label="Name" req full><input value={newClient.name} onChange={(e) => setNewClient({ ...newClient, name: e.target.value })} /></Field>
              <Field label="Contact person"><input value={newClient.contact ?? ""} onChange={(e) => setNewClient({ ...newClient, contact: e.target.value })} /></Field>
              <Field label="Phone"><input value={newClient.phone ?? ""} onChange={(e) => setNewClient({ ...newClient, phone: e.target.value })} /></Field>
              <Field label="Email"><input value={newClient.email ?? ""} onChange={(e) => setNewClient({ ...newClient, email: e.target.value })} /></Field>
              <Field label="GSTIN"><input value={newClient.gstin ?? ""} onChange={(e) => setNewClient({ ...newClient, gstin: e.target.value })} /></Field>
              <Field label="Address" full><input value={newClient.address ?? ""} onChange={(e) => setNewClient({ ...newClient, address: e.target.value })} /></Field>
            </div>
          </div>
        )}
        <Field label="Service / scope of work" req><input {...bind("material")} placeholder="e.g. Mining Plan preparation – Limestone" /></Field>
        <Field label="Site / mine"><input {...bind("site")} /></Field>
        <Field label={`Quantity (${unit})`} req><input type="number" step="any" {...bind("qty")} /></Field>
        <Field label={`Rate per ${unit} (₹)`} req><input type="number" step="any" {...bind("rate")} /></Field>
        <Field label="Status">
          <select {...bind("status")}>{ORDER_STATUSES.map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}</select>
        </Field>
        <Field label="Target date"><DateInput {...bind("delivery")} /></Field>
        <Field label="Notes (client PO, payment terms, scope)" full><textarea rows={5} {...bind("notes")} /></Field>
        <div className="calc">
          Project fee (before GST): <b>{money(r2((Number(v.qty) || 0) * (Number(v.rate) || 0)))}</b>
        </div>
      </div>
    </Modal>
  );
}

export function InvoiceForm({ invoice, fromOrderId, onClose }: { invoice?: Invoice; fromOrderId?: string; onClose: Close }) {
  const { db, calc, update } = useDb();
  const clients = useClientOptions();
  const unit = db.settings.unit;
  const s = db.settings;

  const creditFor = (clientId: string) => {
    const c = db.clients.find((x) => x.id === clientId);
    return c && c.creditDays !== undefined && String(c.creditDays) !== "" ? Number(c.creditDays) : s.creditDays;
  };
  const fromOrder = fromOrderId ? db.orders.find((o) => o.id === fromOrderId) : undefined;
  const initDate = invoice?.date ?? today();
  const initClient = invoice?.clientId ?? fromOrder?.clientId ?? "";
  const { v, set, setV, bind } = useForm({
    no: invoice?.no ?? s.invPrefix + pad(s.nextInv),
    date: initDate,
    clientId: initClient,
    orderId: invoice?.orderId ?? fromOrder?.id ?? "",
    material: invoice?.material ?? fromOrder?.material ?? "",
    vehicle: invoice?.vehicle ?? "",
    qty: String(invoice?.qty ?? (fromOrder ? Math.max(0, r2(fromOrder.qty - calc.orderInvoicedQty(fromOrder))) : "")),
    rate: String(invoice?.rate ?? fromOrder?.rate ?? ""),
    gst: String(invoice?.gst ?? s.defaultGst),
    other: String(invoice?.other ?? 0),
    due: invoice?.due ?? addDays(initDate, creditFor(initClient)),
    notes: invoice?.notes ?? "",
  });

  const pickOrder = (orderId: string) => {
    const o = db.orders.find((x) => x.id === orderId);
    if (!o) return set("orderId", "");
    setV((p) => ({
      ...p,
      orderId,
      clientId: o.clientId,
      material: o.material,
      rate: String(o.rate),
      qty: String(Math.max(0, r2(o.qty - calc.orderInvoicedQty(o, invoice?.id)))),
      due: p.date ? addDays(p.date, creditFor(o.clientId)) : p.due,
    }));
  };
  const pickClient = (clientId: string) => setV((p) => ({ ...p, clientId, due: p.date ? addDays(p.date, creditFor(clientId)) : p.due }));
  const pickDate = (date: string) => setV((p) => ({ ...p, date, due: date ? addDays(date, creditFor(p.clientId)) : p.due }));

  const amounts = { qty: Number(v.qty) || 0, rate: Number(v.rate) || 0, gst: Number(v.gst) || 0, other: Number(v.other) || 0 };

  const save = async () => {
    if (!checkRequired([[v.no, "Invoice no."], [v.date, "Invoice date"], [v.clientId, "Client"], [v.material, "Material"], [v.qty, "Quantity"], [v.rate, "Rate"]])) return;
    const data = { ...v, ...amounts, orderId: v.orderId || undefined };
    await update((d) => {
      if (invoice) Object.assign(d.invoices.find((i) => i.id === invoice.id)!, data);
      else {
        d.invoices.push({ id: uid(), ...data });
        d.settings.nextInv++;
      }
    });
    onClose();
  };

  return (
    <Modal title={invoice ? "Edit Invoice" : "New Invoice"} onClose={onClose} footer={<Footer onClose={onClose} onSave={save} />}>
      <div className="grid2">
        <Field label="Invoice no." req><input {...bind("no")} /></Field>
        <Field label="Invoice date" req><DateInput value={v.date} clearable={false} onChange={(e) => pickDate(e.target.value)} /></Field>
        <Field label="Client" req>
          <select value={v.clientId} onChange={(e) => pickClient(e.target.value)}>
            <option value="">— Select client —</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
        <Field label="For project (optional)">
          <select value={v.orderId} onChange={(e) => pickOrder(e.target.value)}>
            <option value="">— None —</option>
            {db.orders
              .filter((o) => o.id === v.orderId || ((!v.clientId || o.clientId === v.clientId) && o.status !== "Completed" && o.status !== "Cancelled"))
              .sort((a, b) => b.date.localeCompare(a.date))
              .map((o) => (
                <option key={o.id} value={o.id}>
                  {o.no} · {o.material}{v.clientId ? "" : " · " + calc.clientName(o.clientId)}
                </option>
              ))}
          </select>
        </Field>
        <Field label="Service / description" req><input {...bind("material")} /></Field>
        <Field label="Client PO / work order ref."><input {...bind("vehicle")} /></Field>
        <Field label={`Quantity (${unit})`} req><input type="number" step="any" {...bind("qty")} /></Field>
        <Field label={`Rate per ${unit} (₹)`} req><input type="number" step="any" {...bind("rate")} /></Field>
        <Field label="GST %"><input type="number" step="any" {...bind("gst")} /></Field>
        <Field label="Other charges (freight, royalty etc.) ₹"><input type="number" step="any" {...bind("other")} /></Field>
        <Field label="Payment due date"><DateInput {...bind("due")} /></Field>
        <Field label="Notes"><textarea {...bind("notes")} /></Field>
        <div className="calc">
          Taxable <b>{money(invBase(amounts))}</b> + GST <b>{money(invTax(amounts))}</b> + Other <b>{money(amounts.other)}</b> = Invoice total{" "}
          <b style={{ fontSize: 15 }}>{money(invTotal(amounts))}</b>
        </div>
      </div>
    </Modal>
  );
}

/* ---------------- Payment ---------------- */
export function PaymentForm({ payment, forInvoiceId, onClose }: { payment?: Payment; forInvoiceId?: string; onClose: Close }) {
  const { db, calc, update } = useDb();
  const balOf = (id: string) => {
    const i = db.invoices.find((x) => x.id === id);
    return i ? String(calc.invBal(i)) : "";
  };
  const { v, set, setV, bind } = useForm({
    invoiceId: payment?.invoiceId ?? forInvoiceId ?? "",
    date: payment?.date ?? today(),
    amount: String(payment?.amount ?? (forInvoiceId ? balOf(forInvoiceId) : "")),
    mode: payment?.mode ?? "NEFT",
    ref: payment?.ref ?? "",
    notes: payment?.notes ?? "",
  });
  const inv = db.invoices.find((i) => i.id === v.invoiceId);
  const [clientId, setClientId] = useState(inv?.clientId ?? "");
  const clients = useClientOptions().filter((c) => c.id === clientId || db.invoices.some((i) => i.clientId === c.id && calc.invBal(i) > 0.5));
  const invoices = db.invoices
    .filter((i) => i.id === v.invoiceId || ((!clientId || i.clientId === clientId) && calc.invBal(i) > 0.5))
    .sort((a, b) => a.date.localeCompare(b.date));

  const save = async () => {
    if (!checkRequired([[v.invoiceId, "Invoice"], [v.date, "Payment date"], [v.amount, "Amount"]])) return;
    if (!(Number(v.amount) > 0)) return toast("Enter an amount greater than 0", "error");
    const data = { ...v, amount: Number(v.amount) };
    await update((d) => {
      if (payment) Object.assign(d.payments.find((p) => p.id === payment.id)!, data);
      else d.payments.push({ id: uid(), ...data });
    });
    onClose();
  };

  let summary: React.ReactNode = null;
  if (inv) {
    const tot = invTotal(inv);
    const already = r2(calc.invPaid(inv) - (payment && payment.invoiceId === inv.id ? Number(payment.amount) : 0));
    const after = r2(already + (Number(v.amount) || 0));
    summary = (
      <div className="calc">
        Invoice total <b>{money(tot)}</b> · already received <b>{money(already)}</b> · after this payment:{" "}
        <b>{tot > 0 ? ((after / tot) * 100).toFixed(1) : 0}% paid</b>, balance <b>{money(tot - after)}</b>
      </div>
    );
  }

  return (
    <Modal title={payment ? "Edit Payment" : "Record Payment"} onClose={onClose} footer={<Footer onClose={onClose} onSave={save} />}>
      <div className="grid2">
        <Field label="Client" full>
          <select value={clientId} onChange={(e) => { setClientId(e.target.value); setV((p) => ({ ...p, invoiceId: "", amount: "" })); }}>
            <option value="">— All clients with dues —</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
        <Field label={`Invoice (${invoices.length} with balance due)`} req full>
          <select
            value={v.invoiceId}
            onChange={(e) => {
              const id = e.target.value;
              const c = db.invoices.find((x) => x.id === id)?.clientId;
              if (c) setClientId(c);
              if (payment) set("invoiceId", id);
              else setV((p) => ({ ...p, invoiceId: id, amount: balOf(id) }));
            }}
          >
            <option value="">— Select invoice —</option>
            {invoices.map((i) => (
              <option key={i.id} value={i.id}>
                {i.no} · {fmtDate(i.date)}{clientId ? "" : " · " + calc.clientName(i.clientId)} · due {money(calc.invBal(i))}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Payment date" req><DateInput {...bind("date")} clearable={false} /></Field>
        <Field label="Amount received (₹)" req><input type="number" step="any" {...bind("amount")} /></Field>
        <Field label="Mode">
          <select {...bind("mode")}>{PAYMENT_MODES.map((m) => <option key={m}>{m}</option>)}</select>
        </Field>
        <Field label="UTR / Cheque no."><input {...bind("ref")} /></Field>
        <Field label="Notes" full><textarea {...bind("notes")} /></Field>
        {summary}
      </div>
    </Modal>
  );
}

/* ---------------- Costing ---------------- */
/** Orders that can still take costs: everything except cancelled ones, plus the one already selected. */
function useCostOrders(selected?: string) {
  const { db, calc } = useDb();
  return [...db.orders]
    .filter((o) => o.id === selected || o.status !== "Cancelled")
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((o) => ({ id: o.id, label: `${o.no} · ${calc.clientName(o.clientId)} · ${o.material}` }));
}

export function StaffForm({ staff, onClose }: { staff?: Staff; onClose: Close }) {
  const { db, update } = useDb();
  const s = db.settings;
  const { v, set, bind } = useForm({
    name: staff?.name ?? "",
    role: staff?.role ?? STAFF_ROLES[4],
    monthly: String(staff?.monthly ?? ""),
    rate: String(staff?.rate ?? ""),
    phone: staff?.phone ?? "",
    active: staff?.active === false ? "no" : "yes",
  });
  const auto = hourlyFromMonthly(Number(v.monthly) || 0, s);
  const autoCalc = () => {
    if (!(Number(v.monthly) > 0)) return toast("Enter the monthly cost first", "error");
    set("rate", String(auto));
  };
  const save = async () => {
    if (!checkRequired([[v.name, "Name"], [v.role, "Role"]])) return;
    // No hourly cost typed in but a monthly cost given: work it out
    const rate = Number(v.rate) > 0 ? Number(v.rate) : auto;
    if (!(rate > 0)) return toast("Enter the monthly cost or the hourly cost", "error");
    const data = { name: v.name.trim(), role: v.role.trim(), rate, monthly: Number(v.monthly) || undefined, phone: v.phone.trim(), active: v.active === "yes" };
    await update((d) => {
      if (staff) Object.assign(d.staff.find((x) => x.id === staff.id)!, data);
      else d.staff.push({ id: uid(), ...data });
    });
    toast(staff ? "Person updated" : "Person added");
    onClose();
  };
  const rate = Number(v.rate) || 0;
  return (
    <Modal title={staff ? "Edit person" : "Add person"} onClose={onClose} footer={<Footer onClose={onClose} onSave={save} />}>
      <div className="grid2">
        <Field label="Name" req><input autoFocus {...bind("name")} /></Field>
        <Field label="Role" req>
          <PickOrType value={v.role} onChange={(x) => set("role", x)} options={[...STAFF_ROLES, ...db.staff.map((p) => p.role)].sort()} placeholder="— Select role —" otherLabel="Other role (type it)…" />
        </Field>
        <Field label="Monthly cost to us (₹)">
          <input type="number" step="any" {...bind("monthly")} placeholder="Salary + PF + food + stay" />
        </Field>
        <Field label="Cost per hour (₹)" req>
          <div className="input-btn">
            <input type="number" step="any" {...bind("rate")} />
            <button type="button" className="btn ghost sm" onClick={autoCalc} title={`Monthly cost ÷ (${s.workDays} days × ${s.workHours} h)`}>
              Auto calculate
            </button>
          </div>
        </Field>
        <Field label="Phone"><input {...bind("phone")} /></Field>
        <Field label="Status">
          <select {...bind("active")}>
            <option value="yes">Active</option>
            <option value="no">Inactive (left)</option>
          </select>
        </Field>
        <div className="calc">
          {Number(v.monthly) > 0 ? (
            <>
              {money(Number(v.monthly))} ÷ ({s.workDays} days × {s.workHours} h) = <b>{money(auto)}/hour</b>
              {rate > 0 && Math.abs(rate - auto) >= 0.01 && <> · you entered {money(rate)}</>}
            </>
          ) : (
            <>Enter a monthly cost and click Auto calculate, or type the hourly cost.</>
          )}
          {rate > 0 && <> · a {s.workHours}-hour day costs <b>{money(rate * s.workHours)}</b></>}
        </div>
      </div>
    </Modal>
  );
}

export function WorkLogForm({ log, forOrderId, onClose }: { log?: WorkLog; forOrderId?: string; onClose: Close }) {
  const { db, update } = useDb();
  const orders = useCostOrders(log?.orderId ?? forOrderId);
  const people = db.staff.filter((s) => s.active || s.id === log?.staffId).sort((a, b) => a.name.localeCompare(b.name));
  const { v, setV, bind } = useForm({
    orderId: log?.orderId ?? forOrderId ?? "",
    staffId: log?.staffId ?? "",
    date: log?.date ?? today(),
    hours: String(log?.hours ?? 8),
    rate: String(log?.rate ?? ""),
    notes: log?.notes ?? "",
  });
  const pickPerson = (staffId: string) => setV((p) => ({ ...p, staffId, rate: String(db.staff.find((s) => s.id === staffId)?.rate ?? p.rate) }));
  const save = async (again?: boolean) => {
    if (!checkRequired([[v.orderId, "Order"], [v.staffId, "Person"], [v.date, "Date"], [v.hours, "Hours"], [v.rate, "Hourly cost"]])) return;
    if (!(Number(v.hours) > 0 && Number(v.hours) <= 744)) return toast("Hours must be more than 0 (up to a month: 744)", "error");
    const data = { ...v, hours: Number(v.hours), rate: Number(v.rate) };
    await update((d) => {
      if (log) Object.assign(d.workLogs.find((w) => w.id === log.id)!, data);
      else d.workLogs.push({ id: uid(), ...data, by: "manager", createdAt: new Date().toISOString() });
    });
    toast(`${data.hours} h logged · ${money(data.hours * data.rate)}`);
    if (again) setV((p) => ({ ...p, staffId: "", rate: "", notes: "" }));
    else onClose();
  };
  if (!db.staff.length)
    return (
      <Modal title="Log hours" onClose={onClose} small footer={<button className="btn" onClick={onClose}>OK</button>}>
        <div className="ask-msg">
          Add your team first in <b>the Team page</b>, with each person&apos;s hourly cost.
        </div>
      </Modal>
    );
  return (
    <Modal
      title={log ? "Edit hours" : "Log hours"}
      onClose={onClose}
      footer={
        <>
          <button className="btn ghost" onClick={onClose}>Cancel</button>
          {!log && <button className="btn ghost" onClick={() => save(true)}>Save &amp; add another</button>}
          <button className="btn" onClick={() => save()}>Save</button>
        </>
      }
    >
      <div className="grid2">
        <Field label="Project" req full>
          <select {...bind("orderId")}>
            <option value="">— Select project —</option>
            {orders.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
          </select>
        </Field>
        <Field label="Person" req>
          <select value={v.staffId} onChange={(e) => pickPerson(e.target.value)}>
            <option value="">— Select person —</option>
            {(() => {
              const team = db.orders.find((o) => o.id === v.orderId)?.team ?? [];
              const opt = (s: Staff) => <option key={s.id} value={s.id}>{s.name} · {s.role}</option>;
              const onTeam = people.filter((s) => team.includes(s.id));
              return onTeam.length ? (
                <>
                  <optgroup label="On this project">{onTeam.map(opt)}</optgroup>
                  <optgroup label="Everyone else">{people.filter((s) => !team.includes(s.id)).map(opt)}</optgroup>
                </>
              ) : (
                people.map(opt)
              );
            })()}
          </select>
        </Field>
        <Field label="Date" req><DateInput {...bind("date")} clearable={false} /></Field>
        <Field label="Hours worked (a day, or total for a week/month)" req><input type="number" step="0.5" min="0" {...bind("hours")} /></Field>
        <Field label="Cost per hour (₹)" req><input type="number" step="any" {...bind("rate")} /></Field>
        <Field label="Work done / notes" full><input {...bind("notes")} placeholder="e.g. Drone survey of lease area, day 2" /></Field>
        <div className="calc">
          Cost of this time: <b style={{ fontSize: 15 }}>{money((Number(v.hours) || 0) * (Number(v.rate) || 0))}</b>
        </div>
      </div>
    </Modal>
  );
}

export function ExpenseForm({ expense, forOrderId, onClose }: { expense?: Expense; forOrderId?: string; onClose: Close }) {
  const { db, update } = useDb();
  const orders = useCostOrders(expense?.orderId ?? forOrderId);
  // Suggested types plus any custom ones used before
  const types = [...new Set([...EXPENSE_TYPES, ...db.expenses.map((x) => x.category)])];
  const { v, set, bind } = useForm({
    orderId: expense?.orderId ?? forOrderId ?? "",
    date: expense?.date ?? today(),
    category: expense?.category ?? EXPENSE_TYPES[0],
    amount: String(expense?.amount ?? ""),
    days: "1",
    notes: expense?.notes ?? "",
  });
  const order = db.orders.find((o) => o.id === v.orderId);
  const assigned = order?.team ?? [];
  // New expenses can be split per person; an existing one belongs to at most one person
  const [mode, setMode] = useState<"shared" | "people">(expense ? (expense.staffId ? "people" : "shared") : "shared");
  const [picked, setPicked] = useState<string[]>(expense?.staffId ? [expense.staffId] : []);
  const people = db.staff
    .filter((p) => p.active || picked.includes(p.id))
    .sort((a, b) => Number(assigned.includes(b.id)) - Number(assigned.includes(a.id)) || a.name.localeCompare(b.name));
  const toggle = (id: string) =>
    setPicked((p) => (expense ? [id] : p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  const amount = Number(v.amount) || 0;
  const days = Math.max(1, Number(v.days) || 1);
  const perPerson = r2(amount * days);
  const total = mode === "people" ? r2(perPerson * picked.length) : amount;

  const save = async () => {
    if (!checkRequired([[v.orderId, "Order"], [v.date, "Date"], [v.category, "Type"], [v.amount, "Amount"]])) return;
    if (!(amount > 0)) return toast("Enter an amount greater than 0", "error");
    if (mode === "people" && !picked.length) return toast("Pick at least one person", "error");
    const base = { orderId: v.orderId, date: v.date, category: v.category.trim() };
    const notes = mode === "people" && days > 1 ? [v.notes.trim(), `${days} × ${money(amount)}`].filter(Boolean).join(" · ") : v.notes.trim();
    await update((d) => {
      if (expense) {
        Object.assign(d.expenses.find((x) => x.id === expense.id)!, {
          ...base,
          notes,
          amount: mode === "people" ? perPerson : amount,
          staffId: mode === "people" ? picked[0] : undefined,
        });
      } else if (mode === "people") {
        for (const staffId of picked) d.expenses.push({ id: uid(), ...base, notes, amount: perPerson, staffId });
      } else d.expenses.push({ id: uid(), ...base, notes, amount });
    });
    toast(expense ? "Expense updated" : mode === "people" ? `${picked.length} expenses added · ${money(total)}` : "Expense added");
    onClose();
  };

  return (
    <Modal title={expense ? "Edit expense" : "Add expense"} onClose={onClose} footer={<Footer onClose={onClose} onSave={save} />}>
      <div className="grid2">
        <Field label="Project" req full>
          <select value={v.orderId} onChange={(e) => set("orderId", e.target.value)}>
            <option value="">— Select project —</option>
            {orders.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
          </select>
        </Field>
        <Field label="Type" req>
          <PickOrType value={v.category} onChange={(x) => set("category", x)} options={types} placeholder="— Select type —" otherLabel="Other type (type it)…" />
        </Field>
        <Field label="Date" req><DateInput {...bind("date")} clearable={false} /></Field>

        <div className="f full">
          <label>Who is it for?</label>
          <div className="seg">
            <button type="button" className={mode === "shared" ? "on" : ""} onClick={() => setMode("shared")}>Shared / whole project</button>
            <button type="button" className={mode === "people" ? "on" : ""} onClick={() => setMode("people")}>Per person</button>
          </div>
        </div>

        {mode === "shared" ? (
          <Field label="Amount (₹, before GST)" req full><input type="number" step="any" {...bind("amount")} /></Field>
        ) : (
          <>
            <Field label="Amount per person (₹)" req><input type="number" step="any" {...bind("amount")} placeholder="e.g. 2200 per night" /></Field>
            <Field label="Days / nights"><input type="number" min="1" step="1" {...bind("days")} /></Field>
            <div className="f full">
              <div className="pp-head">
                <label>{expense ? "Person" : "People"}</label>
                {!expense && <span className="muted">{picked.length} selected</span>}
                <span className="pp-links">
                  {assigned.length > 0 && !expense && (
                    <button type="button" className="link" onClick={() => setPicked(assigned.filter((id) => people.some((p) => p.id === id)))}>
                      Project team ({assigned.length})
                    </button>
                  )}
                  {!expense && picked.length > 0 && (
                    <button type="button" className="link" onClick={() => setPicked([])}>Clear</button>
                  )}
                </span>
              </div>
              {people.length ? (
                <div className="pp-grid">
                  {people.map((p) => {
                    const on = picked.includes(p.id);
                    return (
                      <button type="button" key={p.id} className={"pp" + (on ? " on" : "")} onClick={() => toggle(p.id)} aria-pressed={on}>
                        <span className="pp-check">{on ? "✓" : ""}</span>
                        <span className="pp-main">
                          <b>{p.name}</b>
                          <span>{p.role}</span>
                        </span>
                        {assigned.includes(p.id) && <span className="pp-tag">Team</span>}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <span className="muted">No team yet. Add people in the Team page.</span>
              )}
            </div>
          </>
        )}
        <Field label="Notes / bill no." full><input {...bind("notes")} placeholder="e.g. Hotel Mayfair · Bill 4471" /></Field>
        <div className="calc">
          {mode === "people" ? (
            <>
              {money(amount)} × {days} {days === 1 ? "day" : "days"} × {picked.length} {picked.length === 1 ? "person" : "people"} = <b style={{ fontSize: 15 }}>{money(total)}</b>
              {!expense && picked.length > 1 && <> · one entry per person</>}
            </>
          ) : (
            <>Total <b style={{ fontSize: 15 }}>{money(total)}</b></>
          )}
        </div>
      </div>
    </Modal>
  );
}

/** Tick the people who work on an order. */
export function AssignTeamForm({ orderId, onClose }: { orderId: string; onClose: Close }) {
  const { db, update } = useDb();
  const order = db.orders.find((o) => o.id === orderId);
  const [picked, setPicked] = useState<string[]>(order?.team ?? []);
  const [q, setQ] = useState("");
  const people = db.staff
    .filter((p) => p.active || picked.includes(p.id))
    .filter((p) => !q || `${p.name} ${p.role}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => a.role.localeCompare(b.role) || a.name.localeCompare(b.name));
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const daily = picked.reduce((sum, id) => sum + (db.staff.find((p) => p.id === id)?.rate ?? 0) * db.settings.workHours, 0);
  const save = async () => {
    await update((d) => void (d.orders.find((o) => o.id === orderId)!.team = picked));
    toast(`${picked.length} ${picked.length === 1 ? "person" : "people"} assigned`);
    onClose();
  };
  return (
    <Modal title={`Assign team · ${order?.no ?? ""}`} onClose={onClose} footer={<Footer onClose={onClose} onSave={save} />}>
      {!db.staff.length ? (
        <div className="ask-msg">No team yet. Add people in <b>the Team page</b>.</div>
      ) : (
        <>
          <div className="pick-head">
            <input className="pick-search" placeholder="Search name or role" value={q} onChange={(e) => setQ(e.target.value)} />
            <button className="link" onClick={() => setPicked(people.map((p) => p.id))}>Select all</button>
            <button className="link" onClick={() => setPicked([])}>Clear</button>
          </div>
          <div className="pick-list">
            {people.map((p) => (
              <label key={p.id} className={"pick" + (picked.includes(p.id) ? " on" : "")}>
                <input type="checkbox" checked={picked.includes(p.id)} onChange={() => toggle(p.id)} />
                <span className="pick-main"><b>{p.name}</b><span className="muted">{p.role}</span></span>
                <span className="muted">{money(p.rate)}/hr</span>
              </label>
            ))}
          </div>
          <div className="calc" style={{ marginTop: 12 }}>
            {picked.length} selected · team cost about <b>{money(daily)}</b> per {db.settings.workHours}-hour day
          </div>
        </>
      )}
    </Modal>
  );
}

const DAY_NAMES = ["Sundays", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays"];

/** Tick the orders one person works on (the reverse of Assign team). */
export function AssignOrdersForm({ staffId, onClose }: { staffId: string; onClose: Close }) {
  const { db, calc, update } = useDb();
  const person = db.staff.find((p) => p.id === staffId);
  const orders = db.orders
    .filter((o) => (o.status !== "Completed" && o.status !== "Cancelled") || o.team?.includes(staffId))
    .sort((a, b) => b.date.localeCompare(a.date));
  const [picked, setPicked] = useState<string[]>(orders.filter((o) => o.team?.includes(staffId)).map((o) => o.id));
  const [q, setQ] = useState("");
  const shown = orders.filter((o) => !q || `${o.no} ${o.material} ${calc.clientName(o.clientId)}`.toLowerCase().includes(q.toLowerCase()));
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const save = async () => {
    await update((d) => {
      for (const o of d.orders) {
        const team = new Set(o.team ?? []);
        if (picked.includes(o.id)) team.add(staffId);
        else if (orders.some((x) => x.id === o.id)) team.delete(staffId);
        o.team = [...team];
      }
    });
    toast(`${person?.name} is on ${picked.length} project${picked.length === 1 ? "" : "s"}`);
    onClose();
  };
  return (
    <Modal title={`Add to projects · ${person?.name ?? ""}`} onClose={onClose} footer={<Footer onClose={onClose} onSave={save} />}>
      <div className="pick-head">
        <input className="pick-search" placeholder="Search project, client, service" value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="link" onClick={() => setPicked([])}>Clear</button>
      </div>
      <div className="pick-list">
        {shown.map((o) => (
          <label key={o.id} className={"pick" + (picked.includes(o.id) ? " on" : "")}>
            <input type="checkbox" checked={picked.includes(o.id)} onChange={() => toggle(o.id)} />
            <span className="pick-main">
              <b>{o.no} · {o.material}</b>
              <span className="muted">{calc.clientName(o.clientId)}{o.site ? ` · ${o.site}` : ""}</span>
            </span>
            <span className="muted">{o.status}</span>
          </label>
        ))}
        {!shown.length && <div className="muted">No running orders.</div>}
      </div>
    </Modal>
  );
}
