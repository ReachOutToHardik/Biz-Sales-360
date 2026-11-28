"use client";

import { useParams } from "next/navigation";
import { useDb } from "@/components/DbProvider";
import { useDialogs } from "@/components/Dialogs";
import OrderCost from "@/components/OrderCost";

export default function OrderPage() {
  const { id } = useParams<{ id: string }>();
  const { loaded } = useDb();
  const { open, dialog } = useDialogs();
  if (!loaded) return <div className="empty">Loading…</div>;
  return (
    <>
      <OrderCost
        orderId={id}
        onLogHours={(logId) => open.worklog(logId, id)}
        onExpense={(expId) => open.expense(expId, id)}
        onEditOrder={() => open.order(id)}
        onAssign={() => open.assignTeam(id)}
        onInvoice={() => open.invoice(undefined, id)}
      />
      {dialog}
    </>
  );
}
