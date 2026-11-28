"use client";

import { useEffect, useRef, useState } from "react";
import { Icon, type IconName } from "./icons";

export function Bar({ pct }: { pct: number }) {
  const p = Math.max(0, Math.min(100, pct || 0));
  const color = p >= 100 ? "var(--ok)" : p > 0 ? "var(--warn)" : "#c3c8d2";
  return (
    <span className="barwrap">
      <span className="bar">
        <i style={{ width: `${p}%`, background: color }} />
      </span>
      <span className="pct">{p.toFixed(0)}%</span>
    </span>
  );
}

const BADGE: Record<string, string> = {
  Paid: "b-paid",
  Partial: "b-partial",
  Unpaid: "b-unpaid",
  Overdue: "b-overdue",
  Completed: "b-paid",
  Submitted: "b-info",
  "In Progress": "b-partial",
  Pending: "b-unpaid",
  Cancelled: "b-overdue",
};
/** How a project status reads on screen (the stored value stays the same). */
export const STATUS_LABEL: Record<string, string> = { Pending: "Not started", "In Progress": "In progress" };
export const statusLabel = (s: string) => STATUS_LABEL[s] ?? s;
export function Badge({ s, children }: { s: string; children?: React.ReactNode }) {
  return <span className={`badge ${BADGE[s] || "b-unpaid"}`}>{children ?? statusLabel(s)}</span>;
}

export function Modal({
  title,
  onClose,
  children,
  footer,
  wide,
  small,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  wide?: boolean;
  small?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  return (
    <dialog ref={ref} className={wide ? "wide" : small ? "small" : ""} onCancel={(e) => (e.preventDefault(), onClose())}>
      <div className="dlg-head">
        <h3>{title}</h3>
        <button className="x" onClick={onClose} aria-label="Close">
          ×
        </button>
      </div>
      <div className="dlg-body">{children}</div>
      {footer && <div className="dlg-foot">{footer}</div>}
    </dialog>
  );
}

export function Field({ label, req, full, children }: { label: string; req?: boolean; full?: boolean; children: React.ReactNode }) {
  return (
    <div className={"f" + (full ? " full" : "")}>
      <label>
        {label}
        {req && " *"}
      </label>
      {children}
    </div>
  );
}

export function Card({
  label,
  value,
  sub,
  color,
  pct,
  icon,
  tone = "ink",
}: {
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  color?: string;
  pct?: number;
  icon?: IconName;
  tone?: "ink" | "ok" | "bad" | "warn";
}) {
  return (
    <div className="card">
      <div className="kpi-head">
        <div className="lbl">{label}</div>
        {icon && (
          <span className={`chip c-${tone}`}>
            <Icon name={icon} />
          </span>
        )}
      </div>
      <div className="val" style={color ? { color } : undefined}>
        {value}
      </div>
      {pct !== undefined && (
        <div className="bigbar">
          <i style={{ width: `${Math.min(100, pct)}%` }} />
        </div>
      )}
      {sub && <div className="sub">{sub}</div>}
    </div>
  );
}

export function PageTop({ title, sub, action }: { title: string; sub?: string; action?: React.ReactNode }) {
  return (
    <div className="top">
      <div>
        <h2>{title}</h2>
        {sub && <p>{sub}</p>}
      </div>
      {action}
    </div>
  );
}

/** Shows a long list 50 rows at a time. Resets when the filters (deps) change. */
export function usePaged<T>(list: T[], deps: unknown[], size = 50) {
  const [n, setN] = useState(size);
  const key = JSON.stringify(deps);
  useEffect(() => setN(size), [key, size]);
  const rows = list.slice(0, n);
  const pager =
    list.length > size ? (
      <div className="pager">
        <span>
          Showing {rows.length} of {list.length}
        </span>
        {rows.length < list.length && (
          <span style={{ display: "flex", gap: 6 }}>
            <button className="btn sm ghost" onClick={() => setN(n + size)}>Show {Math.min(size, list.length - n)} more</button>
            <button className="btn sm ghost" onClick={() => setN(list.length)}>Show all</button>
          </span>
        )}
      </div>
    ) : null;
  return { rows, pager };
}

const singular = (w: string) => (w === "people" ? "person" : w.endsWith("ies") ? w.slice(0, -3) + "y" : w.replace(/s$/, ""));

/** Search box + filters + result count, shown at the top of a table. */
export function FilterBar({
  q,
  onQ,
  placeholder = "Search",
  count,
  noun = "results",
  children,
}: {
  q: string;
  onQ: (v: string) => void;
  placeholder?: string;
  count?: number;
  noun?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="filterbar">
      <label className="fsearch">
        <Icon name="search" size={16} />
        <input value={q} onChange={(e) => onQ(e.target.value)} placeholder={placeholder} aria-label={placeholder} />
        {q && (
          <button type="button" className="fclear" aria-label="Clear search" onClick={() => onQ("")}>
            ×
          </button>
        )}
      </label>
      {children}
      {count !== undefined && (
        <span className="fcount">
          {count} {count === 1 ? singular(noun) : noun}
        </span>
      )}
    </div>
  );
}

/** Dropdown filter. The first option is the "show everything" choice; any other choice is highlighted. */
export function FilterSelect({ value, onChange, label, options }: { value: string; onChange: (v: string) => void; label: string; options: [string, string][] }) {
  return (
    <select className={"fsel" + (value !== options[0][0] ? " on" : "")} value={value} onChange={(e) => onChange(e.target.value)} aria-label={label}>
      {options.map(([v, l]) => (
        <option key={v} value={v}>
          {l}
        </option>
      ))}
    </select>
  );
}

export function IconBtn({ icon, title, onClick, danger, go }: { icon: IconName; title: string; onClick: () => void; danger?: boolean; go?: boolean }) {
  return (
    <button className={"icon-btn" + (danger ? " del" : "") + (go ? " go" : "")} title={title} aria-label={title} onClick={onClick}>
      <Icon name={icon} />
    </button>
  );
}

export function Empty({ cols, children }: { cols: number; children: React.ReactNode }) {
  return (
    <tr>
      <td colSpan={cols} className="empty">
        {children}
      </td>
    </tr>
  );
}
