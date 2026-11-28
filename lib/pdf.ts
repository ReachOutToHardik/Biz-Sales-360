import type { Calc } from "./calc";
import { fmtDate, invBase, invTax, invTotal, qtyFmt, r2, today } from "./calc";
import type { Db } from "./types";

// jsPDF's built-in fonts have no ₹ glyph, so PDFs use "Rs." with Indian digit grouping.
const amt = (n: unknown) => "Rs. " + r2(n).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen",
  "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
function words(n: number): string {
  if (n < 20) return ONES[n];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? " " + ONES[n % 10] : "");
  if (n < 1000) return ONES[Math.floor(n / 100)] + " Hundred" + (n % 100 ? " " + words(n % 100) : "");
  for (const [v, name] of [[1e7, "Crore"], [1e5, "Lakh"], [1e3, "Thousand"]] as const)
    if (n >= v) return words(Math.floor(n / v)) + " " + name + (n % v ? " " + words(n % v) : "");
  return "";
}
/** "Rupees Twelve Lakh Five Thousand and Fifty Paise Only" */
export function amountInWords(n: number) {
  const rupees = Math.floor(r2(n));
  const paise = Math.round((r2(n) - rupees) * 100);
  return "Rupees " + (words(rupees) || "Zero") + (paise ? " and " + words(paise) + " Paise" : "") + " Only";
}

const safe = (s: string) => s.replace(/[^\w\-]+/g, "_");

const BRAND: [number, number, number] = [15, 118, 110]; // app teal
const LIME: [number, number, number] = [141, 198, 63]; // logo green
const INK: [number, number, number] = [15, 23, 42];
const MUTED: [number, number, number] = [100, 116, 139];
const LINE: [number, number, number] = [226, 232, 240];
const SOFT: [number, number, number] = [240, 253, 250];
const M = 36; // page margin

/** The company logo as a data URL (loaded once). */
let logoCache: Promise<{ data: string; w: number; h: number } | null> | null = null;
export function loadLogo() {
  logoCache ??= fetch("/mining360-logo-trim.png")
    .then((r) => (r.ok ? r.blob() : Promise.reject(new Error("no logo"))))
    .then(
      (b) =>
        new Promise<{ data: string; w: number; h: number }>((res, rej) => {
          const fr = new FileReader();
          fr.onload = () => {
            const img = new Image();
            img.onload = () => res({ data: String(fr.result), w: img.naturalWidth, h: img.naturalHeight });
            img.onerror = rej;
            img.src = String(fr.result);
          };
          fr.onerror = rej;
          fr.readAsDataURL(b);
        }),
    )
    .catch(() => null);
  return logoCache;
}

async function setup(landscape = false) {
  const [{ jsPDF }, { default: autoTable }, logo] = await Promise.all([import("jspdf"), import("jspdf-autotable"), loadLogo()]);
  const doc = new jsPDF({ unit: "pt", format: "a4", orientation: landscape ? "landscape" : "portrait" });
  return { doc, autoTable, logo };
}

type Doc = Awaited<ReturnType<typeof setup>>["doc"];
type Logo = Awaited<ReturnType<typeof setup>>["logo"];

/** Letterhead: logo and company on the left, document title on the right. Returns the y below it. */
function letterhead(doc: Doc, db: Db, title: string, sub: string[], logo: Logo) {
  const s = db.settings;
  const W = doc.internal.pageSize.getWidth();
  doc.setFillColor(...BRAND).rect(0, 0, W, 5, "F");
  doc.setFillColor(...LIME).rect(0, 5, W, 1.5, "F");

  let x = M;
  const top = 24;
  if (logo) {
    const h = 58, w = (logo.w / logo.h) * h;
    doc.addImage(logo.data, "PNG", M, top, w, h);
    x = M + w + 14;
  }
  const textW = W / 2 - (x - M);
  doc.setTextColor(...INK).setFont("helvetica", "bold").setFontSize(13);
  const name: string[] = doc.splitTextToSize(s.company || "Your Company", textW);
  doc.text(name, x, top + 14);
  doc.setFont("helvetica", "normal").setFontSize(8.5).setTextColor(...MUTED);
  const lines = [
    ...doc.splitTextToSize((s.address || "").replace(/\n/g, ", "), textW),
    [s.phone, s.email].filter(Boolean).join("  ·  "),
    s.gstin ? "GSTIN " + s.gstin : "",
  ].filter(Boolean) as string[];
  doc.text(lines, x, top + 14 + name.length * 15);

  doc.setTextColor(...BRAND).setFont("helvetica", "bold").setFontSize(18);
  doc.text(title, W - M, top + 16, { align: "right" });
  doc.setTextColor(...INK).setFont("helvetica", "normal").setFontSize(9);
  doc.text(sub, W - M, top + 32, { align: "right" });

  const y = Math.max(top + 62, top + 14 + name.length * 15 + lines.length * 11, top + 32 + sub.length * 12) + 8;
  doc.setDrawColor(...LINE).setLineWidth(0.8).line(M, y, W - M, y);
  return y + 18;
}

/** Footer on every page: company contact, when it was made, page numbers. */
function footer(doc: Doc, db: Db) {
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight();
  const n = doc.getNumberOfPages();
  const made = new Date().toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
  for (let p = 1; p <= n; p++) {
    doc.setPage(p);
    doc.setDrawColor(...BRAND).setLineWidth(0.6).line(M, H - 34, W - M, H - 34);
    doc.setFont("helvetica", "normal").setFontSize(7.5).setTextColor(...MUTED);
    doc.text([db.settings.company, db.settings.phone, db.settings.email].filter(Boolean).join("  ·  "), M, H - 22);
    doc.text(`Made on ${made}  ·  Page ${p} of ${n}`, W - M, H - 22, { align: "right" });
  }
}

/** Small summary boxes in a row (label over value). Returns the y below them. */
/** jsPDF's fonts have no ₹ sign: turn it into "Rs. ". */
const rs = (t: string) => t.replace(/₹\s?/g, "Rs. ");

function summaryBoxes(doc: Doc, y: number, boxes: [string, string, ("ok" | "bad" | undefined)?][]) {
  if (!boxes.length) return y;
  const W = doc.internal.pageSize.getWidth();
  const gap = 8, bw = (W - 2 * M - gap * (boxes.length - 1)) / boxes.length;
  boxes.forEach(([k, raw, tone], i) => {
    const v = rs(raw);
    const x = M + i * (bw + gap);
    doc.setDrawColor(...LINE).setFillColor(248, 250, 252).roundedRect(x, y, bw, 44, 4, 4, "FD");
    doc.setFillColor(...BRAND).rect(x, y + 6, 2.5, 32, "F");
    doc.setFont("helvetica", "normal").setFontSize(7.5).setTextColor(...MUTED).text(k.toUpperCase(), x + 10, y + 16);
    const col: [number, number, number] = tone === "ok" ? [5, 150, 105] : tone === "bad" ? [220, 38, 38] : INK;
    doc.setFont("helvetica", "bold").setFontSize(v.length > 16 ? 9.5 : 11).setTextColor(...col).text(v, x + 10, y + 33);
  });
  doc.setFont("helvetica", "normal");
  return y + 58;
}

/** Shared table look: teal header, light stripes. */
const TABLE = {
  theme: "striped" as const,
  headStyles: { fillColor: BRAND, textColor: 255, fontStyle: "bold" as const, fontSize: 8.5, cellPadding: 6 },
  footStyles: { fillColor: SOFT, textColor: INK, fontStyle: "bold" as const, fontSize: 8.5 },
  styles: { fontSize: 8.5, cellPadding: 5, textColor: INK, lineColor: LINE, overflow: "linebreak" as const },
  alternateRowStyles: { fillColor: [248, 250, 252] as [number, number, number] },
};

// ---------- Any list, exported as a branded PDF ----------
export interface ExportCol<T> {
  header: string;
  get: (r: T) => string | number | null | undefined;
  type?: "text" | "money" | "number" | "date";
  /** Add up this column in the totals row. */
  total?: boolean;
  /** Relative width in Excel (characters). */
  width?: number;
}
export interface ExportSpec<T> {
  title: string;
  file: string;
  /** What the export covers, e.g. "Period: 01 Apr 2026 – 28 Nov 2026", "Status: Overdue". */
  filters?: string[];
  /** Summary boxes above the table. */
  summary?: [string, string][];
  columns: ExportCol<T>[];
  rows: T[];
}
const cellText = <T,>(c: ExportCol<T>, r: T) => {
  const v = c.get(r);
  if (v === null || v === undefined || v === "") return "";
  if (c.type === "money") return r2(v).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (c.type === "number") return Number(v).toLocaleString("en-IN", { maximumFractionDigits: 2 });
  if (c.type === "date") return fmtDate(String(v));
  return rs(String(v));
};

export async function tablePdf<T>(db: Db, spec: ExportSpec<T>) {
  const landscape = spec.columns.length > 6;
  const { doc, autoTable, logo } = await setup(landscape);
  const sub = [`${spec.rows.length} ${spec.rows.length === 1 ? "row" : "rows"}`, ...(spec.filters ?? [])];
  let y = letterhead(doc, db, spec.title.toUpperCase(), sub.slice(0, 4).map(rs), logo);
  if (sub.length > 4) {
    doc.setFontSize(8.5).setTextColor(...MUTED).text(rs(sub.slice(4).join("   ·   ")), M, y - 4);
    y += 10;
  }
  y = summaryBoxes(doc, y, (spec.summary ?? []).slice(0, landscape ? 6 : 4));
  const hasTotals = spec.columns.some((c) => c.total);
  autoTable(doc, {
    startY: y,
    margin: { left: M, right: M, bottom: 48 },
    head: [spec.columns.map((c) => (c.type === "money" ? `${c.header} (Rs.)` : c.header))],
    body: spec.rows.map((r) => spec.columns.map((c) => cellText(c, r))),
    foot: hasTotals
      ? [spec.columns.map((c, i) => {
          if (!c.total) return i === 0 ? "Total" : "";
          const sum = r2(spec.rows.reduce((t, r) => t + (Number(c.get(r)) || 0), 0));
          return c.type === "money" ? sum.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : sum.toLocaleString("en-IN");
        })]
      : undefined,
    showFoot: "lastPage",
    ...TABLE,
    columnStyles: Object.fromEntries(spec.columns.map((c, i) => [i, c.type === "money" ? { halign: "right" as const, minCellWidth: 74 } : c.type === "number" ? { halign: "right" as const } : c.type === "date" ? { cellWidth: 62 } : {}])),
    didParseCell: (d) => {
      if (d.section === "foot" && (spec.columns[d.column.index]?.type === "money" || spec.columns[d.column.index]?.type === "number")) d.cell.styles.halign = "right";
    },
  });
  footer(doc, db);
  doc.save(`${safe(spec.file)}_${today()}.pdf`);
}


export async function invoicePdf(db: Db, calc: Calc, id: string) {
  const i = db.invoices.find((x) => x.id === id);
  if (!i) return;
  const c = db.clients.find((x) => x.id === i.clientId);
  const o = db.orders.find((x) => x.id === i.orderId);
  const unit = db.settings.unit;
  const { doc, autoTable, logo } = await setup();
  const W = doc.internal.pageSize.getWidth();

  const sub = [`Invoice no: ${i.no}`, `Date: ${fmtDate(i.date)}`];
  if (i.due) sub.push(`Due date: ${fmtDate(i.due)}`);
  let y = letterhead(doc, db, "TAX INVOICE", sub, logo);

  // Bill to / dispatch details
  doc.setFont("helvetica", "bold").setFontSize(8.5).setTextColor(...MUTED);
  doc.text("BILL TO", M, y);
  doc.text("PROJECT DETAILS", W / 2 + 10, y);
  doc.setFont("helvetica", "bold").setFontSize(11).setTextColor(...INK);
  const nameLines = doc.splitTextToSize(c?.name || "", W / 2 - 2 * M);
  doc.text(nameLines, M, y + 16);
  doc.setFont("helvetica", "normal").setFontSize(9.5);
  const addr = [...doc.splitTextToSize(c?.address || "", W / 2 - 2 * M), c?.gstin ? "GSTIN: " + c.gstin : "", c?.phone || ""].filter(Boolean);
  doc.text(addr, M, y + 16 + nameLines.length * 13);
  const disp = [o ? "Project: " + o.no : "", i.vehicle ? "Your PO / WO ref.: " + i.vehicle : "", o?.site ? "Site: " + o.site : ""].filter(Boolean);
  doc.text(disp.length ? disp : ["—"], W / 2 + 10, y + 16);
  y += 16 + nameLines.length * 13 + Math.max(addr.length, disp.length) * 12 + 14;

  autoTable(doc, {
    startY: y,
    margin: { left: M, right: M },
    head: [["#", "Description of service", `Qty (${unit})`, `Rate / ${unit}`, "Amount"]],
    body: [["1", i.material, qtyFmt(i.qty), amt(i.rate), amt(invBase(i))]],
    ...TABLE,
    styles: { ...TABLE.styles, fontSize: 9.5, cellPadding: 7 },
    columnStyles: { 0: { cellWidth: 26 }, 2: { halign: "right", cellWidth: 46 }, 3: { halign: "right", cellWidth: 100 }, 4: { halign: "right", cellWidth: 110 } },
  });
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;

  const rows: [string, string, boolean?][] = [
    ["Taxable value", amt(invBase(i))],
    [`GST @ ${Number(i.gst) || 0}%`, amt(invTax(i))],
  ];
  if (Number(i.other)) rows.push(["Reimbursements", amt(i.other)]);
  rows.push(["Invoice total", amt(invTotal(i)), true]);
  rows.push(["Received", amt(calc.invPaid(i))]);
  rows.push(["Balance due", amt(calc.invBal(i)), true]);
  autoTable(doc, {
    startY: y,
    margin: { left: W - M - 250, right: M },
    body: rows.map(([k, v]) => [k, v]),
    theme: "plain",
    styles: { fontSize: 9.5, cellPadding: 5, textColor: INK },
    columnStyles: { 1: { halign: "right" } },
    didParseCell: (d) => {
      if (rows[d.row.index]?.[2]) {
        d.cell.styles.fontStyle = "bold";
        d.cell.styles.fillColor = SOFT;
      }
    },
  });
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 18;

  doc.setFont("helvetica", "bold").setFontSize(8.5).setTextColor(...MUTED).text("AMOUNT IN WORDS", M, y);
  doc.setFont("helvetica", "normal").setFontSize(9.5).setTextColor(...INK);
  const w = doc.splitTextToSize(amountInWords(invTotal(i)), W - 2 * M);
  doc.text(w, M, y + 14);
  y += 14 + w.length * 12 + 10;
  if (i.notes) {
    doc.setFont("helvetica", "bold").setFontSize(8.5).setTextColor(...MUTED).text("NOTES", M, y);
    doc.setFont("helvetica", "normal").setFontSize(9.5).setTextColor(...INK).text(doc.splitTextToSize(i.notes, W - 2 * M), M, y + 14);
  }

  const H = doc.internal.pageSize.getHeight();
  doc.setFontSize(9).setTextColor(...INK).text(`For ${db.settings.company || "the company"}`, W - M, H - 100, { align: "right" });
  doc.setDrawColor(203, 213, 225).line(W - 200, H - 60, W - M, H - 60);
  doc.setFontSize(8.5).setTextColor(...MUTED).text("Authorised signatory", W - M, H - 48, { align: "right" });

  footer(doc, db);
  doc.save(`Invoice_${safe(i.no)}.pdf`);
}

export async function statementPdf(db: Db, calc: Calc, clientId: string, range: { from?: string; to?: string } = {}) {
  const c = db.clients.find((x) => x.id === clientId);
  if (!c) return;
  const st = calc.clientStats(clientId);
  const { doc, autoTable, logo } = await setup();
  const W = doc.internal.pageSize.getWidth();
  const periodLine = range.from || range.to ? `Period: ${range.from ? fmtDate(range.from) : "Start"} – ${range.to ? fmtDate(range.to) : fmtDate(today())}` : "Period: All transactions";
  let y = letterhead(doc, db, "STATEMENT", [`Statement date: ${fmtDate(today())}`, periodLine], logo);

  doc.setFont("helvetica", "bold").setFontSize(8.5).setTextColor(...MUTED).text("ACCOUNT", M, y);
  doc.setFont("helvetica", "bold").setFontSize(11).setTextColor(...INK);
  const nameLines = doc.splitTextToSize(c.name, W - 2 * M);
  doc.text(nameLines, M, y + 16);
  doc.setFont("helvetica", "normal").setFontSize(9.5);
  const info = [c.gstin && "GSTIN: " + c.gstin, c.city, c.phone].filter(Boolean).join("   ");
  if (info) doc.text(info, M, y + 16 + nameLines.length * 13);
  y += 30 + nameLines.length * 13;

  y = summaryBoxes(doc, y, [
    ["Total billed", amt(st.billed)],
    ["Received", amt(st.paid), "ok"],
    ["Balance due", amt(st.bal), st.bal > 0.5 ? "bad" : undefined],
    ["Overdue", amt(st.overdue), st.overdue > 0.5 ? "bad" : undefined],
  ]);

  // Ledger: invoices as debits, payments as credits, with opening and running balance
  const all: { date: string; type: string; ref: string; dr: number; cr: number }[] = [];
  for (const i of db.invoices.filter((x) => x.clientId === clientId)) all.push({ date: i.date, type: "Invoice", ref: i.no, dr: invTotal(i), cr: 0 });
  for (const p of db.payments) {
    const i = db.invoices.find((x) => x.id === p.invoiceId);
    if (i?.clientId === clientId) all.push({ date: p.date, type: "Payment · " + p.mode, ref: i.no + (p.ref ? " / " + p.ref : ""), dr: 0, cr: Number(p.amount) || 0 });
  }
  all.sort((a, b) => a.date.localeCompare(b.date) || (a.dr ? -1 : 1));
  const { from, to } = range;
  const opening = r2(all.filter((e) => from && e.date < from).reduce((s, e) => s + e.dr - e.cr, 0));
  const entries = all.filter((e) => (!from || e.date >= from) && (!to || e.date <= to));
  const drcr = (n: number) => (Math.abs(n) < 0.005 ? amt(0) : `${amt(Math.abs(n))} ${n > 0 ? "Dr" : "Cr"}`);
  let run = opening;
  autoTable(doc, {
    startY: y,
    margin: { left: M, right: M },
    head: [["Date", "Particulars", "Debit", "Credit", "Balance"]],
    body: [
      [from ? fmtDate(from) : "", "Opening balance", "", "", drcr(opening)],
      ...entries.map((e) => {
        run = r2(run + e.dr - e.cr);
        return [fmtDate(e.date), e.type + "\n" + e.ref, e.dr ? amt(e.dr) : "", e.cr ? amt(e.cr) : "", drcr(run)];
      }),
    ],
    foot: [["", "Closing balance", amt(entries.reduce((s, e) => s + e.dr, 0)), amt(entries.reduce((s, e) => s + e.cr, 0)), drcr(run)]],
    didParseCell: (d) => {
      if (d.section === "body" && d.row.index === 0) d.cell.styles.fontStyle = "bold";
    },
    ...TABLE,
    footStyles: { ...TABLE.footStyles, halign: "right" },
    columnStyles: { 0: { cellWidth: 60 }, 2: { halign: "right", cellWidth: 100 }, 3: { halign: "right", cellWidth: 100 }, 4: { halign: "right", cellWidth: 118, fontStyle: "bold" } },
  });

  footer(doc, db);
  doc.save(`Statement_${safe(c.name)}_${today()}.pdf`);
}
