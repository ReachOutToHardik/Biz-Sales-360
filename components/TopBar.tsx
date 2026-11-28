"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { useDb } from "./DbProvider";
import { useDialogs } from "./Dialogs";
import { logout } from "./AuthGate";
import { Icon, type IconName } from "./icons";
import { fmtDate, short, today } from "@/lib/calc";

type Hit = { group: string; label: string; sub?: string; icon: IconName; run: () => void };

/** Bar across the top of the office app: search everything (Ctrl+K), create anything, alerts, account. */
export default function TopBar() {
  const { db, calc } = useDb();
  const { open, dialog } = useDialogs();
  const router = useRouter();
  const [search, setSearch] = useState(false);
  const [menu, setMenu] = useState<"" | "new" | "bell" | "me">("");
  const bar = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setSearch(true); }
      if (e.key === "/" && !/input|textarea|select/i.test((e.target as HTMLElement).tagName)) { e.preventDefault(); setSearch(true); }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => bar.current && !bar.current.contains(e.target as Node) && setMenu("");
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [menu]);

  // ---- Alerts ----
  const now = today();
  const days = (a: string, b: string) => Math.round((Date.parse(a) - Date.parse(b)) / 864e5);
  const alerts = useMemo(() => {
    const out: { tone: "bad" | "warn"; title: string; sub: string; go: () => void }[] = [];
    const overdue = db.invoices.filter((i) => calc.invStatus(i) === "Overdue");
    for (const i of overdue.sort((a, b) => (a.due || "").localeCompare(b.due || "")).slice(0, 5))
      out.push({ tone: "bad", title: `${short(calc.invBal(i))} overdue · ${calc.clientName(i.clientId)}`, sub: `${i.no} · ${days(now, i.due!)} days late`, go: () => router.push(`/clients/${i.clientId}`) });
    const soon = db.invoices.filter((i) => calc.invBal(i) > 0.5 && i.due && i.due >= now && days(i.due, now) <= 7);
    if (soon.length) out.push({ tone: "warn", title: `${soon.length} invoice${soon.length === 1 ? "" : "s"} due this week`, sub: short(soon.reduce((s, i) => s + calc.invBal(i), 0)) + " to collect", go: () => router.push("/invoices") });
    const running = db.orders.filter((o) => o.status === "In Progress" || o.status === "Pending" || o.status === "Submitted");
    for (const o of running.filter((o) => !o.team?.length)) out.push({ tone: "warn", title: `No team on ${o.no}`, sub: o.material, go: () => router.push(`/orders/${o.id}`) });
    for (const o of running.filter((o) => o.delivery && o.delivery < now)) out.push({ tone: "bad", title: `${o.no} is past its target date`, sub: `Target was ${fmtDate(o.delivery)}`, go: () => router.push(`/orders/${o.id}`) });
    const risk = running.filter((o) => { const v = calc.orderEcon(o).verdict; return v === "May lose money" || v === "Losing money"; });
    for (const o of risk) out.push({ tone: "bad", title: `${o.no} may lose money`, sub: o.material, go: () => router.push(`/orders/${o.id}`) });
    const blocked = db.workLogs.filter((w) => w.status === "blocked" && days(now, w.date) <= 7);
    if (blocked.length) out.push({ tone: "warn", title: `${blocked.length} blocked report${blocked.length === 1 ? "" : "s"} this week`, sub: "From the team's daily reports", go: () => router.push("/work-log") });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db]);

  const NEW: [string, IconName, () => void][] = [
    ["Project", "orders", () => open.order()],
    ["Invoice", "invoices", () => open.invoice()],
    ["Payment received", "payments", () => open.payment()],
    ["Expense", "rupee", () => open.expense()],
    ["Client", "clients", () => open.client()],
    ["Team member", "user", () => open.staff()],
  ];

  return (
    <>
      <div className="topbar" ref={bar}>
        <button className="tb-search" onClick={() => setSearch(true)}>
          <Icon name="search" size={16} />
          <span>Search projects, clients, invoices, people…</span>
          <kbd>Ctrl K</kbd>
        </button>
        <div className="tb-right">
          <div className="tb-rel">
            <button className="btn" onClick={() => setMenu(menu === "new" ? "" : "new")}><Icon name="plus" size={16} /> New</button>
            {menu === "new" && (
              <div className="tb-pop right" style={{ width: 220 }}>
                {NEW.map(([l, ic, fn]) => (
                  <button key={l} onClick={() => { setMenu(""); fn(); }}><Icon name={ic} size={16} /> {l}</button>
                ))}
              </div>
            )}
          </div>
          <div className="tb-rel">
            <button className="tb-icon" aria-label="Alerts" onClick={() => setMenu(menu === "bell" ? "" : "bell")}>
              <Icon name="bell" size={18} />
              {alerts.length > 0 && <span className="tb-badge">{alerts.length > 9 ? "9+" : alerts.length}</span>}
            </button>
            {menu === "bell" && (
              <div className="tb-pop right tb-alerts">
                <div className="tb-pop-h">Needs your attention <span className="muted">{alerts.length}</span></div>
                {alerts.length === 0 && <div className="empty">All clear. Nothing needs you right now.</div>}
                {alerts.map((a, i) => (
                  <button key={i} className="tb-alert" onClick={() => { setMenu(""); a.go(); }}>
                    <i className={a.tone} />
                    <span><b>{a.title}</b><small>{a.sub}</small></span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="tb-rel">
            <button className="tb-me" onClick={() => setMenu(menu === "me" ? "" : "me")} aria-label="Account">
              <span className="avatar">{(db.settings.company || "M").slice(0, 1)}</span>
            </button>
            {menu === "me" && (
              <div className="tb-pop right" style={{ width: 220 }}>
                <div className="tb-pop-h">{db.settings.company || "Owner"}<span className="muted">Owner</span></div>
                <button onClick={() => { setMenu(""); router.push("/settings"); }}><Icon name="settings" size={16} /> Settings</button>
                <button onClick={logout}><Icon name="user" size={16} /> Log out</button>
              </div>
            )}
          </div>
        </div>
      </div>
      {search && <Palette onClose={() => setSearch(false)} onNew={NEW} />}
      {dialog}
    </>
  );
}

/** Ctrl+K: type anything, jump straight to it. */
function Palette({ onClose, onNew }: { onClose: () => void; onNew: [string, IconName, () => void][] }) {
  const { db, calc } = useDb();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [i, setI] = useState(0);
  const list = useRef<HTMLDivElement>(null);

  const go = (href: string) => () => router.push(href);
  const hits: Hit[] = useMemo(() => {
    const ql = q.trim().toLowerCase();
    const has = (...v: (string | undefined)[]) => !ql || v.some((x) => (x || "").toLowerCase().includes(ql));
    const pages: Hit[] = ([
      ["Home", "/", "dashboard"], ["Projects", "/orders", "orders"], ["Clients", "/clients", "clients"], ["Invoices", "/invoices", "invoices"],
      ["Payments", "/payments", "payments"], ["Costs", "/expenses", "rupee"], ["Team", "/people", "briefcase"], ["Timesheets", "/work-log", "list"],
      ["Profit by project", "/costing", "trendUp"], ["Team hours & cost", "/analytics", "chart"], ["Settings", "/settings", "settings"],
    ] as [string, string, IconName][]).filter(([l]) => has(l)).map(([l, h, ic]) => ({ group: "Go to", label: l, icon: ic, run: go(h) }));
    const actions: Hit[] = onNew.filter(([l]) => has("new " + l, "add " + l, l)).map(([l, ic, fn]) => ({ group: "Create", label: `New ${l.toLowerCase()}`, icon: ic, run: fn }));
    if (!ql) return [...actions, ...pages];
    const projects = db.orders.filter((o) => has(o.no, o.material, o.site, calc.clientName(o.clientId))).slice(0, 6)
      .map((o) => ({ group: "Projects", label: `${o.no} · ${o.material}`, sub: calc.clientName(o.clientId), icon: "orders" as IconName, run: go(`/orders/${o.id}`) }));
    const clients = db.clients.filter((c) => has(c.name, c.contact, c.city, c.gstin, c.phone)).slice(0, 5)
      .map((c) => ({ group: "Clients", label: c.name, sub: [c.city, short(calc.clientStats(c.id).bal) + " due"].filter(Boolean).join(" · "), icon: "clients" as IconName, run: go(`/clients/${c.id}`) }));
    const invoices = db.invoices.filter((x) => has(x.no, calc.clientName(x.clientId), x.material)).slice(0, 5)
      .map((x) => ({ group: "Invoices", label: `${x.no} · ${calc.clientName(x.clientId)}`, sub: `${calc.invStatus(x)} · ${fmtDate(x.date)}`, icon: "invoices" as IconName, run: go(x.orderId ? `/orders/${x.orderId}` : `/clients/${x.clientId}`) }));
    const people = db.staff.filter((p) => has(p.name, p.role, p.email)).slice(0, 4)
      .map((p) => ({ group: "People", label: p.name, sub: p.role, icon: "user" as IconName, run: go("/people") }));
    return [...projects, ...clients, ...invoices, ...people, ...actions, ...pages];
  }, [q, db, calc, onNew]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => setI(0), [q]);
  useEffect(() => { list.current?.querySelector(".on")?.scrollIntoView({ block: "nearest" }); }, [i]);
  const pick = (h?: Hit) => { if (!h) return; onClose(); h.run(); };

  let last = "";
  return (
    <div className="cmdk-back" onMouseDown={onClose}>
      <div className="cmdk" onMouseDown={(e) => e.stopPropagation()}>
        <div className="cmdk-in">
          <Icon name="search" size={18} />
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Type a project no., client, invoice, person or page…"
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") { e.preventDefault(); setI((x) => Math.min(hits.length - 1, x + 1)); }
              if (e.key === "ArrowUp") { e.preventDefault(); setI((x) => Math.max(0, x - 1)); }
              if (e.key === "Enter") pick(hits[i]);
              if (e.key === "Escape") onClose();
            }}
          />
          <kbd>Esc</kbd>
        </div>
        <div className="cmdk-list" ref={list}>
          {hits.length === 0 && <div className="empty">Nothing found for “{q}”</div>}
          {hits.map((h, k) => {
            const head = h.group !== last ? (last = h.group) : null;
            return (
              <div key={k}>
                {head && <div className="cmdk-g">{head}</div>}
                <button className={"cmdk-item" + (k === i ? " on" : "")} onMouseEnter={() => setI(k)} onClick={() => pick(h)}>
                  <Icon name={h.icon} size={16} />
                  <span className="cmdk-t"><b>{h.label}</b>{h.sub && <small>{h.sub}</small>}</span>
                  <Icon name="arrowR" size={14} />
                </button>
              </div>
            );
          })}
        </div>
        <div className="cmdk-foot"><span><kbd>↑</kbd><kbd>↓</kbd> move</span><span><kbd>Enter</kbd> open</span><span><kbd>Esc</kbd> close</span></div>
      </div>
    </div>
  );
}
