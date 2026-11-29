"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useDb } from "./DbProvider";
import { logout } from "./AuthGate";
import { Icon, type IconName } from "./icons";

/** [link, label, icon, other pages that belong to the same menu item] */
type Item = [string, string, IconName, string[]?];
const MAIN: Item[] = [
  ["/", "Home", "dashboard"],
  ["/orders", "Projects", "orders"],
  ["/clients", "Clients", "clients"],
  ["/invoices", "Billing", "invoices", ["/payments"]],
  ["/expenses", "Costs", "rupee"],
  ["/people", "Team", "briefcase", ["/work-log"]],
  ["/costing", "Reports", "chart", ["/analytics"]],
];

export default function Sidebar() {
  const path = usePathname();
  const { db } = useDb();
  // Desktop: full menu or slim icon rail (remembered). Mobile: slide-in drawer.
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem("bs360.sidebar") === "collapsed");
    } catch {}
  }, []);
  const toggle = () =>
    setCollapsed((c) => {
      try { localStorage.setItem("bs360.sidebar", c ? "open" : "collapsed"); } catch {}
      return !c;
    });

  useEffect(() => setMobileOpen(false), [path]);
  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMobileOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mobileOpen]);

  const item = ([href, label, icon, also = []]: Item) => (
    <Link key={href} href={href} className={[href, ...also].some((h) => path === h || (h !== "/" && path.startsWith(h + "/"))) ? "active" : ""} title={collapsed ? label : undefined}>
      <Icon name={icon} />
      <span className="lbl">{label}</span>
    </Link>
  );

  return (
    <>
      <div className="mobile-bar">
        <button className="icon-btn" aria-label="Open menu" onClick={() => setMobileOpen(true)}>
          <Icon name="menu" />
        </button>
        <img className="mark sm" src="/mining360-mark.png" alt="Mining 360" />
        <span className="brand-name">Biz Sales 360</span>
      </div>
      <div className={"scrim" + (mobileOpen ? " show" : "")} onClick={() => setMobileOpen(false)} />

      <aside className={(collapsed ? "collapsed" : "") + (mobileOpen ? " open" : "")}>
        <div className="brand">
          <img className="mark" src="/mining360-mark.png" alt="Mining 360" />
          <div className="brand-text">
            <div className="brand-name">Biz Sales 360</div>
            <div className="brand-sub">{db.settings.company || "Receivables & billing"}</div>
          </div>
        </div>
        <nav>
          {MAIN.map(item)}
          <div className="nav-gap" />
          {item(["/settings", "Settings", "settings"])}
        </nav>
        <button className="collapse-row" onClick={logout} title="Log out" aria-label="Log out">
          <Icon name="user" />
          <span className="lbl">Log out</span>
        </button>
        <button className="collapse-row toggle" onClick={toggle} title={collapsed ? "Expand menu" : "Collapse menu"} aria-label={collapsed ? "Expand menu" : "Collapse menu"}>
          <Icon name="chevrons" />
          <span className="lbl">Collapse</span>
        </button>
      </aside>
    </>
  );
}
