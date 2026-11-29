"use client";

import { useCallback, useEffect, useState } from "react";
import { logout } from "./AuthGate";
import { Icon } from "./icons";
import { toast } from "./Notify";

/** What /api/portal sends to the Team and Project manager screens (no money, no salaries). */
export interface PortalLog { id: string; orderId: string; staffId: string; date: string; hours: number; task?: string; notes?: string; status?: "done" | "progress" | "blocked"; by?: string; createdAt?: string }
export interface PortalOrder { id: string; no: string; material: string; site?: string; client: string; status: string; date?: string; team?: string[] }
export interface PortalData {
  role: "team" | "manager";
  me: { id: string; name: string; role: string };
  settings: { company: string; workHours: number; weeklyOff: number };
  orders: PortalOrder[];
  staff?: { id: string; name: string; role: string }[];
  logs: PortalLog[];
  /** Manager only: client names (to start a project) and our own company (so a PO's vendor isn't taken for the client). */
  clients?: { id: string; name: string; gstin?: string }[];
  us?: { name: string; gstin?: string; phone?: string; email?: string };
  /** Id of the project just created by this request. */
  created?: string;
  /** Manager only: all-time hours per order. */
  totals?: Record<string, { hours: number; entries: number; first: string; last: string; people: Record<string, number> }>;
}

export function usePortal() {
  const [data, setData] = useState<PortalData | null>(null);
  const load = useCallback(async () => {
    const res = await fetch("/api/portal", { cache: "no-store" });
    if (res.status === 401) return window.location.replace("/login");
    setData(await res.json());
  }, []);
  useEffect(() => {
    load();
    const onShow = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onShow);
    return () => document.removeEventListener("visibilitychange", onShow);
  }, [load]);

  /** Send a change; the server answers with the updated view (returned). Returns false if it was refused. */
  const send = useCallback(async (body: Record<string, unknown>) => {
    const res = await fetch("/api/portal", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (res.status === 401) {
      window.location.replace("/login");
      return false;
    }
    const out = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast(out.error || "Could not save", "error");
      return false;
    }
    setData(out);
    return out as PortalData;
  }, []);
  return { data, send, reload: load };
}

/** Top bar for the Team and PM screens: logo, screen name, who's logged in, log out. */
export function PortalShell({ title, name, sub, children }: { title: string; name: string; sub?: string; children: React.ReactNode }) {
  const [logo, setLogo] = useState(true);
  return (
    <div className="portal">
      <header className="portal-bar">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {logo ? <img src="/mining360-logo-trim.png" alt="" onError={() => setLogo(false)} /> : <div className="logo sm">360</div>}
        <div>
          <div className="pb-title">{title}</div>
          {sub && <div className="pb-sub">{sub}</div>}
        </div>
        <div className="pb-right">
          <div className="pb-who">{name}<span>Logged in</span></div>
          <button className="btn ghost sm" onClick={logout}><Icon name="user" size={15} /> Log out</button>
        </div>
      </header>
      <main className="portal-main">{children}</main>
    </div>
  );
}
