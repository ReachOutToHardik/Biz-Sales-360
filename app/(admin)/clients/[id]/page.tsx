"use client";

import { useParams } from "next/navigation";
import { useDb } from "@/components/DbProvider";
import { useDialogs } from "@/components/Dialogs";
import Statement from "@/components/Statement";

export default function ClientPage() {
  const { id } = useParams<{ id: string }>();
  const { loaded } = useDb();
  const { open, dialog } = useDialogs();
  if (!loaded) return <div className="empty">Loading…</div>;
  return (
    <>
      <Statement clientId={id} onCollect={(invId) => open.payment(undefined, invId)} onEdit={() => open.client(id)} />
      {dialog}
    </>
  );
}
