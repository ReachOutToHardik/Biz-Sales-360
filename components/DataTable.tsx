"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { DateRange, presetRange, type Range } from "./DateRange";
import { ExportMenu } from "./ExportMenu";
import { Icon } from "./icons";
import { fmtDate, money } from "@/lib/calc";
import type { ExportCol } from "@/lib/pdf";

/*
 * One table for every list in the app, like a proper business tool:
 * saved views (tabs with counts), search, date range, a filter builder (pick a column, pick values
 * or a range), sort by any column, show/hide columns, rows per page, select rows for bulk actions,
 * totals for what is shown, and Export of exactly what is on screen.
 * Column choice, sort and page size are remembered per table on this computer.
 */

export interface Col<T> {
  key: string;
  label: string;
  /** Plain value: used for sorting, filtering, totals and export. */
  get: (r: T) => string | number | null | undefined;
  /** How the cell looks (defaults to the formatted value). */
  render?: (r: T) => React.ReactNode;
  type?: "text" | "money" | "number" | "date";
  /** Offer this column in the filter builder as a pick-list (status, client, type…). */
  pick?: boolean;
  /** Hidden until turned on in "Columns". */
  hidden?: boolean;
  /** Add it up in the footer and in exports. */
  total?: boolean;
  /** Not sortable. */
  noSort?: boolean;
  width?: number | string;
  /** Text shown under the main value (second line). */
  sub?: (r: T) => React.ReactNode;
}
export interface View<T> { key: string; label: string; test: (r: T) => boolean; tone?: "bad" | "warn" | "ok" }
export interface Bulk<T> { label: string; danger?: boolean; run: (rows: T[]) => void | Promise<void> }

type Filter = { key: string; values?: string[]; min?: string; max?: string; text?: string };
export type Sort = { key: string; dir: 1 | -1 } | null;

const fmt = <T,>(c: Col<T>, r: T): string => {
  const v = c.get(r);
  if (v === null || v === undefined || v === "") return "—";
  if (c.type === "money") return money(Number(v));
  if (c.type === "number") return Number(v).toLocaleString("en-IN", { maximumFractionDigits: 2 });
  if (c.type === "date") return fmtDate(String(v)) || "—";
  return String(v);
};
const isNum = <T,>(c: Col<T>) => c.type === "money" || c.type === "number";

function usePrefs<P>(id: string, initial: P) {
  const [p, setP] = useState<P>(initial);
  const loaded = useRef(false);
  useEffect(() => {
    try {
      const s = localStorage.getItem("bs360.table.v2." + id);
      if (s) setP({ ...initial, ...JSON.parse(s) });
    } catch {}
    loaded.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  useEffect(() => {
    if (!loaded.current) return;
    try { localStorage.setItem("bs360.table.v2." + id, JSON.stringify(p)); } catch {}
  }, [id, p]);
  return [p, setP] as const;
}

function Pop({ open, onClose, children, align = "left", width = 280 }: { open: boolean; onClose: () => void; children: React.ReactNode; align?: "left" | "right"; width?: number }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => box.current && !box.current.contains(e.target as Node) && onClose();
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    setTimeout(() => document.addEventListener("mousedown", close), 0);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", key); };
  }, [open, onClose]);
  if (!open) return null;
  return <div ref={box} className={"dt-pop " + align} style={{ width }}>{children}</div>;
}

export function DataTable<T>({
  id, title, rows, columns, rowKey, views = [], search, dateKey, defaultRange = "all",
  onRowClick, actions, bulk = [], empty = "Nothing here yet", toolbar, defaultSort = null,
}: {
  /** Remembers this table's settings. */
  id: string;
  /** Used for export titles. */
  title: string;
  rows: T[];
  columns: Col<T>[];
  rowKey: (r: T) => string;
  views?: View<T>[];
  /** Text to search in for a row. */
  search: (r: T) => string;
  /** Column key holding the date the date-range filter applies to. */
  dateKey?: string;
  defaultRange?: string;
  onRowClick?: (r: T) => void;
  actions?: (r: T) => React.ReactNode;
  bulk?: Bulk<T>[];
  empty?: React.ReactNode;
  toolbar?: React.ReactNode;
  /** Sort used until the person picks their own, e.g. newest first. */
  defaultSort?: Sort;
}) {
  const [prefs, setPrefs] = usePrefs(id, { hidden: columns.filter((c) => c.hidden).map((c) => c.key), size: 25, sort: defaultSort as Sort });
  const [view, setView] = useState(views[0]?.key ?? "");
  const [q, setQ] = useState("");
  const [range, setRange] = useState<Range>(() => presetRange(defaultRange));
  const [filters, setFilters] = useState<Filter[]>([]);
  const [page, setPage] = useState(0);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [pop, setPop] = useState<"" | "filter" | "cols">("");
  const [editing, setEditing] = useState<string>(""); // column key being set up in the filter popover

  const col = (k: string) => columns.find((c) => c.key === k);
  const visible = columns.filter((c) => !prefs.hidden.includes(c.key));
  const dateCol = dateKey ? col(dateKey) : undefined;

  // ---- Filtering pipeline ----
  const base = useMemo(() => {
    const ql = q.trim().toLowerCase();
    return rows.filter((r) => {
      if (dateCol) {
        const d = String(dateCol.get(r) ?? "");
        if (d && (d < range.from || d > range.to)) return false;
      }
      for (const f of filters) {
        const c = col(f.key);
        if (!c) continue;
        const v = c.get(r);
        if (f.values?.length && !f.values.includes(String(v ?? "—"))) return false;
        if (isNum(c)) {
          if (f.min !== undefined && f.min !== "" && Number(v ?? 0) < Number(f.min)) return false;
          if (f.max !== undefined && f.max !== "" && Number(v ?? 0) > Number(f.max)) return false;
        } else if (c.type === "date") {
          if (f.min && String(v ?? "") < f.min) return false;
          if (f.max && String(v ?? "") > f.max) return false;
        }
        if (f.text && !String(v ?? "").toLowerCase().includes(f.text.toLowerCase())) return false;
      }
      return !ql || search(r).toLowerCase().includes(ql);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, q, filters, range.from, range.to, dateKey]);
  const counts = views.map((v) => base.filter(v.test).length);
  const activeView = views.find((v) => v.key === view);
  const filtered = activeView ? base.filter(activeView.test) : base;
  const sorted = useMemo(() => {
    const s = prefs.sort;
    const c = s && col(s.key);
    if (!s || !c) return filtered;
    return [...filtered].sort((a, b) => {
      const x = c.get(a), y = c.get(b);
      if (isNum(c)) return ((Number(x) || 0) - (Number(y) || 0)) * s.dir;
      return String(x ?? "").localeCompare(String(y ?? ""), "en-IN", { numeric: true }) * s.dir;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filtered, prefs.sort]);

  useEffect(() => setPage(0), [q, filters, view, range.from, range.to, prefs.size]);
  useEffect(() => setSel(new Set()), [q, filters, view, range.from, range.to]);
  const pages = Math.max(1, Math.ceil(sorted.length / prefs.size));
  const pg = Math.min(page, pages - 1);
  const shown = sorted.slice(pg * prefs.size, pg * prefs.size + prefs.size);
  const selected = sorted.filter((r) => sel.has(rowKey(r)));
  const allOnPage = shown.length > 0 && shown.every((r) => sel.has(rowKey(r)));

  const toggleSort = (c: Col<T>) => {
    if (c.noSort) return;
    const s = prefs.sort;
    const next: Sort = !s || s.key !== c.key ? { key: c.key, dir: isNum(c) || c.type === "date" ? -1 : 1 } : s.dir === (isNum(c) || c.type === "date" ? -1 : 1) ? { key: c.key, dir: (s.dir * -1) as 1 | -1 } : null;
    setPrefs({ ...prefs, sort: next });
  };
  const setFilter = (f: Filter) => setFilters((all) => {
    const empty = !f.values?.length && !f.min && !f.max && !f.text;
    const rest = all.filter((x) => x.key !== f.key);
    return empty ? rest : [...rest, f];
  });
  const filterOf = (k: string) => filters.find((f) => f.key === k) ?? { key: k };
  const optionsFor = (c: Col<T>) => {
    const m = new Map<string, number>();
    for (const r of rows) { const v = String(c.get(r) ?? "—"); m.set(v, (m.get(v) ?? 0) + 1); }
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  };
  const chipText = (f: Filter) => {
    const c = col(f.key);
    if (!c) return "";
    if (f.values?.length) return `${c.label}: ${f.values.length > 2 ? `${f.values.slice(0, 2).join(", ")} +${f.values.length - 2}` : f.values.join(", ")}`;
    if (f.text) return `${c.label} contains “${f.text}”`;
    const show = (v?: string) => (v ? (c.type === "date" ? fmtDate(v) : c.type === "money" ? money(Number(v)) : v) : "");
    if (f.min && f.max) return `${c.label}: ${show(f.min)} – ${show(f.max)}`;
    if (f.min) return `${c.label} ≥ ${show(f.min)}`;
    return `${c.label} ≤ ${show(f.max)}`;
  };

  const exportCols: ExportCol<T>[] = visible.map((c) => ({ header: c.label, get: c.get, type: c.type, total: c.total }));
  const exportRows = selected.length ? selected : sorted;
  const exportFilters = [
    activeView && activeView.key !== views[0]?.key ? `View: ${activeView.label}` : "",
    dateCol && range.key !== "all" ? `${dateCol.label}: ${fmtDate(range.from)} – ${fmtDate(range.to)}` : "",
    ...filters.map(chipText),
    q ? `Search: “${q}”` : "",
    selected.length ? `${selected.length} selected rows` : "",
  ].filter(Boolean);
  const totals = visible.map((c) => (c.total ? sorted.reduce((s, r) => s + (Number(c.get(r)) || 0), 0) : null));
  const anyFilter = q || filters.length || (dateCol && range.key !== defaultRange);
  const cols = visible.length + (bulk.length ? 1 : 0) + (actions ? 1 : 0);

  return (
    <div className="dt">
      {views.length > 0 && (
        <div className="dt-views">
          {views.map((v, i) => (
            <button key={v.key} className={"dt-view" + (view === v.key ? " on" : "") + (v.tone ? " " + v.tone : "")} onClick={() => setView(v.key)}>
              {v.label} <span className="n">{counts[i]}</span>
            </button>
          ))}
        </div>
      )}

      <div className="dt-bar">
        <label className="dt-search">
          <Icon name="search" size={16} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search…" />
          {q && <button className="x" onClick={() => setQ("")} aria-label="Clear search">×</button>}
        </label>
        {dateCol && <DateRange value={range} onChange={setRange} />}

        <div className="dt-rel">
          <button className={"dt-btn" + (filters.length ? " on" : "")} onClick={() => { setPop(pop === "filter" ? "" : "filter"); setEditing(""); }}>
            <Icon name="filter" size={15} /> Filter{filters.length ? ` · ${filters.length}` : ""}
          </button>
          <Pop open={pop === "filter"} onClose={() => setPop("")} width={300} align="right">
            {!editing ? (
              <div className="dt-menu">
                <div className="dt-menu-h">Filter by</div>
                {columns.filter((c) => c.pick || isNum(c) || c.type === "date").map((c) => (
                  <button key={c.key} onClick={() => setEditing(c.key)}>
                    <span>{c.label}</span>
                    {filters.some((f) => f.key === c.key) ? <span className="dot" /> : <span className="muted">›</span>}
                  </button>
                ))}
              </div>
            ) : (() => {
              const c = col(editing)!;
              const f = filterOf(editing);
              return (
                <div className="dt-fedit">
                  <button className="link dt-back" onClick={() => setEditing("")}>‹ {c.label}</button>
                  {c.pick ? (
                    <div className="dt-opts">
                      {optionsFor(c).map(([v, n]) => {
                        const on = f.values?.includes(v) ?? false;
                        return (
                          <label key={v} className="dt-opt">
                            <input type="checkbox" checked={on} onChange={() => setFilter({ key: c.key, values: on ? (f.values ?? []).filter((x) => x !== v) : [...(f.values ?? []), v] })} />
                            <span>{v}</span>
                            <span className="muted">{n}</span>
                          </label>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="dt-range">
                      <label>From<input type={c.type === "date" ? "date" : "number"} value={f.min ?? ""} onChange={(e) => setFilter({ ...f, min: e.target.value })} placeholder="Any" /></label>
                      <label>To<input type={c.type === "date" ? "date" : "number"} value={f.max ?? ""} onChange={(e) => setFilter({ ...f, max: e.target.value })} placeholder="Any" /></label>
                    </div>
                  )}
                  <div className="dt-fedit-foot">
                    <button className="btn sm ghost" onClick={() => setFilter({ key: c.key })}>Clear</button>
                    <button className="btn sm" onClick={() => setPop("")}>Done</button>
                  </div>
                </div>
              );
            })()}
          </Pop>
        </div>

        <div className="dt-rel">
          <button className="dt-btn" onClick={() => setPop(pop === "cols" ? "" : "cols")}><Icon name="columns" size={15} /> Columns</button>
          <Pop open={pop === "cols"} onClose={() => setPop("")} width={240} align="right">
            <div className="dt-menu">
              <div className="dt-menu-h">Show columns</div>
              {columns.map((c) => (
                <label key={c.key} className="dt-opt">
                  <input
                    type="checkbox"
                    checked={!prefs.hidden.includes(c.key)}
                    disabled={!prefs.hidden.includes(c.key) && visible.length <= 1}
                    onChange={() => setPrefs({ ...prefs, hidden: prefs.hidden.includes(c.key) ? prefs.hidden.filter((k) => k !== c.key) : [...prefs.hidden, c.key] })}
                  />
                  <span>{c.label}</span>
                </label>
              ))}
              <button className="link dt-reset" onClick={() => setPrefs({ ...prefs, hidden: columns.filter((c) => c.hidden).map((c) => c.key) })}>Reset to default</button>
            </div>
          </Pop>
        </div>

        <div className="dt-bar-right">
          {toolbar}
          <ExportMenu build={() => ({ title, file: title.replace(/\s+/g, "_"), filters: exportFilters, rows: exportRows, columns: exportCols })} />
        </div>
      </div>

      {(filters.length > 0 || anyFilter) && (
        <div className="dt-chips">
          {filters.map((f) => (
            <span key={f.key} className="dt-chip">
              <button onClick={() => { setEditing(f.key); setPop("filter"); }}>{chipText(f)}</button>
              <button className="x" aria-label="Remove filter" onClick={() => setFilter({ key: f.key })}>×</button>
            </span>
          ))}
          {anyFilter && <button className="link dt-clear" onClick={() => { setQ(""); setFilters([]); setRange(presetRange(defaultRange)); }}>Clear all</button>}
        </div>
      )}

      {selected.length > 0 && (
        <div className="dt-bulk">
          <b>{selected.length} selected</b>
          <button className="link" onClick={() => setSel(new Set(sorted.map(rowKey)))}>Select all {sorted.length}</button>
          <button className="link" onClick={() => setSel(new Set())}>Clear</button>
          <span className="dt-bulk-actions">
            {bulk.map((b) => (
              <button key={b.label} className={"btn sm " + (b.danger ? "danger" : "ghost")} onClick={async () => { await b.run(selected); setSel(new Set()); }}>{b.label}</button>
            ))}
            <span className="muted">Export uses only the selected rows</span>
          </span>
        </div>
      )}

      <div className="dt-wrap">
        <table className="dt-table">
          <thead>
            <tr>
              {bulk.length > 0 && (
                <th className="dt-check">
                  <input type="checkbox" checked={allOnPage} aria-label="Select page" onChange={() => setSel((s) => { const n = new Set(s); shown.forEach((r) => (allOnPage ? n.delete(rowKey(r)) : n.add(rowKey(r)))); return n; })} />
                </th>
              )}
              {visible.map((c) => {
                const s = prefs.sort?.key === c.key ? prefs.sort.dir : 0;
                return (
                  <th key={c.key} className={(isNum(c) ? "num " : "") + (c.noSort ? "" : "sortable") + (s ? " sorted" : "")} style={{ width: c.width }} onClick={() => toggleSort(c)}>
                    {c.label}
                    {!c.noSort && <span className="arrow">{s === 1 ? "▲" : s === -1 ? "▼" : ""}</span>}
                  </th>
                );
              })}
              {actions && <th className="dt-act-h" />}
            </tr>
          </thead>
          <tbody>
            {shown.length === 0 && (
              <tr><td colSpan={cols} className="dt-empty">{rows.length ? <>No rows match. <button className="link" onClick={() => { setQ(""); setFilters([]); setView(views[0]?.key ?? ""); setRange(presetRange(defaultRange)); }}>Clear filters</button></> : empty}</td></tr>
            )}
            {shown.map((r) => {
              const k = rowKey(r);
              return (
                <tr key={k} className={(onRowClick ? "click " : "") + (sel.has(k) ? "sel" : "")} onClick={() => onRowClick?.(r)}>
                  {bulk.length > 0 && (
                    <td className="dt-check" onClick={(e) => e.stopPropagation()}>
                      <input type="checkbox" checked={sel.has(k)} aria-label="Select row" onChange={() => setSel((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; })} />
                    </td>
                  )}
                  {visible.map((c) => (
                    <td key={c.key} className={isNum(c) ? "num" : ""}>
                      {c.render ? c.render(r) : isNum(c) ? <b>{fmt(c, r)}</b> : fmt(c, r)}
                      {c.sub && <div className="muted dt-sub">{c.sub(r)}</div>}
                    </td>
                  ))}
                  {actions && <td className="actions" onClick={(e) => e.stopPropagation()}>{actions(r)}</td>}
                </tr>
              );
            })}
          </tbody>
          {sorted.length > 0 && totals.some((t) => t !== null) && (
            <tfoot>
              <tr className="total">
                {bulk.length > 0 && <td />}
                {visible.map((c, i) => (
                  <td key={c.key} className={isNum(c) ? "num" : ""}>
                    {totals[i] !== null ? (c.type === "money" ? money(totals[i]!) : totals[i]!.toLocaleString("en-IN", { maximumFractionDigits: 2 })) : i === 0 ? `Total · ${sorted.length}` : ""}
                  </td>
                ))}
                {actions && <td />}
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      <div className="dt-foot">
        <span className="muted">
          {sorted.length ? `${pg * prefs.size + 1}–${Math.min(sorted.length, (pg + 1) * prefs.size)} of ${sorted.length}` : "0 rows"}
          {sorted.length !== rows.length ? ` (filtered from ${rows.length})` : ""}
        </span>
        <span className="dt-pages">
          <label className="muted">Rows
            <select value={prefs.size} onChange={(e) => setPrefs({ ...prefs, size: Number(e.target.value) })}>
              {[10, 25, 50, 100].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
          <button className="icon-btn" disabled={pg === 0} onClick={() => setPage(pg - 1)} aria-label="Previous page"><Icon name="chevronL" size={15} /></button>
          <span className="muted">Page {pg + 1} of {pages}</span>
          <button className="icon-btn" disabled={pg >= pages - 1} onClick={() => setPage(pg + 1)} aria-label="Next page"><Icon name="chevronR" size={15} /></button>
        </span>
      </div>
    </div>
  );
}
