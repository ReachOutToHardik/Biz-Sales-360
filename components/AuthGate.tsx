"use client";

import { useEffect, useState } from "react";

export interface Me {
  role: "admin" | "manager" | "team" | null;
  name?: string;
  email?: string;
  staffId?: string;
  home?: string;
  company?: string;
  needsSetup?: boolean;
}

/** Shows its children only to the given role; anyone else goes to the login page or their own screen. */
export default function AuthGate({ role, children }: { role: "admin" | "manager" | "team"; children: (me: Me) => React.ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  useEffect(() => {
    fetch("/api/auth", { cache: "no-store" })
      .then((r) => r.json())
      .then((m: Me) => {
        if (m.role === role) setMe(m);
        else window.location.replace(m.role && m.home ? m.home : "/login");
      })
      .catch(() => window.location.replace("/login"));
  }, [role]);
  if (!me) return <div className="empty" style={{ paddingTop: 80 }}>Loading…</div>;
  return <>{children(me)}</>;
}

export async function logout() {
  await fetch("/api/auth", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "logout" }) });
  window.location.assign("/login");
}
