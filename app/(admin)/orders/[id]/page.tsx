"use client";

import { useParams } from "next/navigation";
import { useDb } from "@/components/DbProvider";
import { useDialogs } from "@/components/Dialogs";
import OrderCost from "@/components/OrderCost";
import { PageSkeleton } from "@/components/Skeleton";

export default function OrderPage() {
  const { id } = useParams<{ id: string }>();
  const { loaded } = useDb();
  const { open, dialog } = useDialogs();
  if (!loaded) return <PageSkeleton kind="detail" />;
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
