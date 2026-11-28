import { loadLogo, type ExportSpec } from "./pdf";
import type { Db } from "./types";
import { today } from "./calc";

/*
 * Any list as a real Excel file: logo and company at the top, what the export covers, then a table
 * with a teal header row, ₹ amounts and real dates (so Excel can sort, filter and add them up),
 * filters on every column, a frozen header and a totals row.
 */
const TEAL = "FF0F766E";
const SOFT = "FFF0FDFA";
const STRIPE = "FFF8FAFC";
const LINE = "FFE2E8F0";
const MONEY = '"₹"#,##0.00;[Red]-"₹"#,##0.00';

export async function tableExcel<T>(db: Db, spec: ExportSpec<T>) {
  const [{ default: ExcelJS }, logo] = await Promise.all([import("exceljs"), loadLogo()]);
  const wb = new ExcelJS.Workbook();
  wb.creator = db.settings.company || "Biz Sales 360";
  wb.created = new Date();
  const ws = wb.addWorksheet(spec.title.replace(/[\\/?*[\]:]/g, " ").slice(0, 31), { views: [{ showGridLines: false }] });
  const cols = spec.columns;
  const n = cols.length;

  // ---- Header block ----
  const first = logo ? 2 : 1; // leave column A for the logo
  if (logo) {
    const id = wb.addImage({ base64: logo.data, extension: "png" });
    ws.addImage(id, { tl: { col: 0.15, row: 0.15 }, ext: { width: (logo.w / logo.h) * 62, height: 62 } });
  }
  const s = db.settings;
  const put = (row: number, text: string, font: Partial<import("exceljs").Font>) => {
    const c = ws.getCell(row, first);
    c.value = text;
    c.font = { name: "Calibri", ...font };
  };
  put(1, s.company || "", { bold: true, size: 14, color: { argb: "FF0F172A" } });
  put(2, spec.title, { bold: true, size: 12, color: { argb: TEAL } });
  put(3, [`${spec.rows.length} rows`, ...(spec.filters ?? [])].join("   ·   "), { size: 9, color: { argb: "FF64748B" } });
  put(4, `Made on ${new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" })}`, { size: 9, color: { argb: "FF64748B" } });
  ws.getRow(1).height = 22;

  // Summary line (label: value) under the header block
  let r = 5;
  if (spec.summary?.length) {
    spec.summary.forEach(([k, v], i) => {
      const c = ws.getCell(r, first + i * 2);
      c.value = `${k}: ${v}`;
      c.font = { size: 10, bold: true, color: { argb: "FF0F172A" } };
    });
    r += 1;
  }
  r += 1;

  // ---- Table ----
  const headRow = r;
  ws.getRow(headRow).values = cols.map((c) => c.header);
  ws.getRow(headRow).eachCell((c) => {
    c.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 10 };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: TEAL } };
    c.alignment = { vertical: "middle", wrapText: true };
    c.border = { bottom: { style: "thin", color: { argb: TEAL } } };
  });
  ws.getRow(headRow).height = 22;

  spec.rows.forEach((row, i) => {
    const values = cols.map((c) => {
      const v = c.get(row);
      if (v === null || v === undefined || v === "") return null;
      if (c.type === "money" || c.type === "number") return Number(v);
      if (c.type === "date") {
        const d = new Date(String(v).slice(0, 10) + "T00:00:00Z");
        return isNaN(d.getTime()) ? String(v) : d;
      }
      return String(v);
    });
    const xr = ws.getRow(headRow + 1 + i);
    xr.values = values;
    cols.forEach((c, j) => {
      const cell = xr.getCell(j + 1);
      if (c.type === "money") cell.numFmt = MONEY;
      if (c.type === "number") cell.numFmt = "#,##0.##";
      if (c.type === "date") cell.numFmt = "dd-mmm-yyyy";
      cell.alignment = { vertical: "top", wrapText: c.type === undefined || c.type === "text" };
      cell.border = { bottom: { style: "hair", color: { argb: LINE } } };
      if (i % 2) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: STRIPE } };
    });
  });

  const last = headRow + spec.rows.length;
  if (cols.some((c) => c.total) && spec.rows.length) {
    const tr = ws.getRow(last + 1);
    cols.forEach((c, j) => {
      const cell = tr.getCell(j + 1);
      const L = ws.getColumn(j + 1).letter;
      if (c.total) {
        cell.value = { formula: `SUBTOTAL(9,${L}${headRow + 1}:${L}${last})` };
        cell.numFmt = c.type === "money" ? MONEY : "#,##0.##";
      } else if (j === 0) cell.value = "Total";
      cell.font = { bold: true };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: SOFT } };
      cell.border = { top: { style: "thin", color: { argb: TEAL } } };
    });
  }

  ws.autoFilter = { from: { row: headRow, column: 1 }, to: { row: headRow, column: n } };
  ws.views = [{ state: "frozen", ySplit: headRow, showGridLines: false }];

  // Column widths from the content (capped)
  cols.forEach((c, j) => {
    const lens = [c.header.length, ...spec.rows.slice(0, 300).map((row) => String(c.get(row) ?? "").length)];
    const auto = c.type === "date" ? 13 : c.type === "money" ? 16 : Math.min(48, Math.max(10, ...lens) + 2);
    ws.getColumn(j + 1).width = c.width ?? auto;
  });
  if (logo && ws.getColumn(1).width! < 12) ws.getColumn(1).width = 12;

  ws.pageSetup = { orientation: n > 6 ? "landscape" : "portrait", fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 };

  const buf = await wb.xlsx.writeBuffer();
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  a.download = `${spec.file.replace(/[^\w-]+/g, "_")}_${today()}.xlsx`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
