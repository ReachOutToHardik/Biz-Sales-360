"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useDb } from "./DbProvider";
import { AssignOrdersForm, AssignTeamForm, ClientForm, ExpenseForm, InvoiceForm, OrderForm, PaymentForm, StaffForm, WorkLogForm } from "./forms";
import { toast } from "./Notify";

type Open =
  | { kind: "client"; id?: string }
  | { kind: "order"; id?: string }
  | { kind: "invoice"; id?: string; fromOrderId?: string }
  | { kind: "payment"; id?: string; forInvoiceId?: string }
  | { kind: "staff"; id?: string }
  | { kind: "worklog"; id?: string; forOrderId?: string }
  | { kind: "expense"; id?: string; forOrderId?: string }
  | { kind: "assignTeam"; id: string }
  | { kind: "assignOrders"; id: string }
  | null;

/** One place that knows how to open every add/edit dialog. */
export function useDialogs() {
  const { db } = useDb();
  const router = useRouter();
  const [open, setOpen] = useState<Open>(null);
  const close = () => setOpen(null);

  const guard = (need: "clients" | "invoices" | "orders", msg: string) => {
    if (db[need].length) return true;
    toast(msg, "info");
    return false;
  };

  const actions = {
    client: (id?: string) => setOpen({ kind: "client", id }),
    order: (id?: string) => guard("clients", "Add a client first.") && setOpen({ kind: "order", id }),
    invoice: (id?: string, fromOrderId?: string) => guard("clients", "Add a client first.") && setOpen({ kind: "invoice", id, fromOrderId }),
    payment: (id?: string, forInvoiceId?: string) => guard("invoices", "Create an invoice first.") && setOpen({ kind: "payment", id, forInvoiceId }),
    // Client and order details are full pages
    statement: (id: string) => router.push(`/clients/${id}`),
    staff: (id?: string) => setOpen({ kind: "staff", id }),
    worklog: (id?: string, forOrderId?: string) => guard("orders", "Create a project first.") && setOpen({ kind: "worklog", id, forOrderId }),
    expense: (id?: string, forOrderId?: string) => guard("orders", "Create a project first.") && setOpen({ kind: "expense", id, forOrderId }),
    orderCost: (id: string) => router.push(`/orders/${id}`),
    assignTeam: (orderId: string) => setOpen({ kind: "assignTeam", id: orderId }),
    assignOrders: (staffId: string) => setOpen({ kind: "assignOrders", id: staffId }),
  };

  let node: React.ReactNode = null;
  if (open?.kind === "client") node = <ClientForm client={db.clients.find((x) => x.id === open.id)} onClose={close} />;
  if (open?.kind === "order") node = <OrderForm order={db.orders.find((x) => x.id === open.id)} onClose={close} />;
  if (open?.kind === "invoice")
    node = <InvoiceForm invoice={db.invoices.find((x) => x.id === open.id)} fromOrderId={open.fromOrderId} onClose={close} />;
  if (open?.kind === "payment")
    node = <PaymentForm payment={db.payments.find((x) => x.id === open.id)} forInvoiceId={open.forInvoiceId} onClose={close} />;
  if (open?.kind === "staff") node = <StaffForm staff={db.staff.find((x) => x.id === open.id)} onClose={close} />;
  if (open?.kind === "worklog")
    node = <WorkLogForm key={open.id ?? "new"} log={db.workLogs.find((x) => x.id === open.id)} forOrderId={open.forOrderId} onClose={close} />;
  if (open?.kind === "expense")
    node = <ExpenseForm key={open.id ?? "new"} expense={db.expenses.find((x) => x.id === open.id)} forOrderId={open.forOrderId} onClose={close} />;

  if (open?.kind === "assignTeam") node = <AssignTeamForm orderId={open.id} onClose={close} />;
  if (open?.kind === "assignOrders") node = <AssignOrdersForm staffId={open.id} onClose={close} />;

  return { open: actions, dialog: node };
}
