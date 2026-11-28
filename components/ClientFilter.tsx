"use client";

import { useDb } from "./DbProvider";

export default function ClientFilter({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { db } = useDb();
  return (
    <select className={"fsel" + (value ? " on" : "")} value={value} onChange={(e) => onChange(e.target.value)} aria-label="Client">
      <option value="">All clients</option>
      {[...db.clients]
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((c) => (
          <option key={c.id} value={c.id}>{c.name}</option>
        ))}
    </select>
  );
}
