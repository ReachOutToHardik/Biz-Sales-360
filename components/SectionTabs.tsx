"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** Pages that sit under one menu item get small tabs at the top, so you can hop between them. */
export const SECTIONS: { name: string; pages: [string, string][] }[] = [
  { name: "Billing", pages: [["/invoices", "Invoices"], ["/payments", "Payments"]] },
  { name: "Team", pages: [["/people", "People"], ["/work-log", "Timesheets"]] },
  { name: "Reports", pages: [["/costing", "Profit by project"], ["/analytics", "Team hours & cost"]] },
];

export default function SectionTabs() {
  const path = usePathname();
  const section = SECTIONS.find((s) => s.pages.some(([href]) => path === href));
  if (!section) return null;
  return (
    <nav className="section-tabs" aria-label={section.name}>
      {section.pages.map(([href, label]) => (
        <Link key={href} href={href} className={path === href ? "on" : ""}>{label}</Link>
      ))}
    </nav>
  );
}
