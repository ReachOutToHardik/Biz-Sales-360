/*
 * Reads a client's PO / work order / service order (or a report) as plain text and picks out what a
 * new project needs. Free and offline: no AI service, just rules tuned for Indian PO formats
 * (SAP-style service orders, typed letters, scanned copies after OCR).
 * Anything it can't find is left empty for the person to fill in.
 */

export interface Extracted {
  client: { name: string; unit: string; contact: string; phone: string; email: string; gstin: string; address: string; city: string };
  /** The client's PO / WO / SO number and its date. */
  ref: string;
  refDate: string;
  docType: string;
  service: string;
  scope: string[];
  site: string;
  mineral: string;
  area: string;
  period: string;
  fee: number;
  gst: number;
  target: string;
  stages: { pct: number; label: string }[];
  /** Which fields were found, for the "we found…" summary. */
  found: string[];
}

const MINERALS = ["limestone", "bauxite", "bentonite", "granite", "marble", "sandstone", "dolomite", "laterite", "china clay", "kaolin", "silica sand", "quartz", "feldspar", "gypsum", "manganese", "iron ore", "chromite", "black trap", "basalt", "fireclay", "ball clay", "lignite", "rock phosphate", "calcite", "mica", "ochre", "red ochre"];

const SERVICES: [RegExp, string][] = [
  [/modification\s+of\s+(?:the\s+)?(?:final\s+mine\s+closure\s+plan|fmcp)/i, "Modification of Final Mine Closure Plan (FMCP)"],
  [/final\s+mine\s+closure\s+plan|\bfmcp\b/i, "Final Mine Closure Plan (FMCP)"],
  [/review\s+of\s+mining\s+plan|\brmp\b/i, "Review of Mining Plan"],
  [/modification\s+of\s+(?:the\s+)?mining\s+plan/i, "Modification of Mining Plan"],
  [/mining\s+plan/i, "Mining Plan preparation"],
  [/environment(?:al)?\s+clearance|\beia\b|\bemp\b|parivesh/i, "Environmental Clearance (EIA/EMP)"],
  [/hydro\s*-?\s*geolog|\bcgwa\b|ground\s*water/i, "Hydrogeological study (CGWA NOC)"],
  [/\bdgps\b|drone|topograph|volume\s+(?:estimation|calculation)\s+survey/i, "DGPS & drone survey"],
  [/exploration|geological\s+mapping|\bg[1-4]\b\s+level/i, "Geological mapping & exploration"],
  [/risk\s+assessment|disaster\s+management/i, "Risk assessment & Disaster Management Plan"],
  [/surpac|pit\s+design|pit\s+optimi/i, "Open-pit design & reserve estimation (Surpac)"],
  [/due\s+diligence/i, "Due diligence"],
  [/environment(?:al)?\s+monitoring|stack\s+monitoring|ambient\s+air/i, "Environmental monitoring"],
  [/\bml\s+application|\bpl\s+application|mining\s+lease\s+application|prospecting\s+licen/i, "PL / ML application"],
  [/training|course/i, "Training"],
  [/laboratory|lab\s+analysis|sample\s+analysis|testing\s+of/i, "Lab analysis"],
];

const tidy = (s: string) => s.replace(/\s+/g, " ").replace(/\s+([,.:;])/g, "$1").trim();
const SMALL = /^(of|and|for|the|in|at|to|on|by|with|ltd|pvt|co)$/i;
const title = (s: string) =>
  tidy(s)
    // short all-capital words are usually codes or initials (ABC, JK): keep them
    .split(" ")
    .map((w) => (/^[A-Z]{2,3}$/.test(w) && !SMALL.test(w) ? w : w.toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase())))
    .join(" ")
    .replace(/\b(Ltd|Pvt|Llp|Gstin|Ibm|Utcl|Mtpa|Ndcw|Fmcp|Pmcp|Rmp|Eia|Emp|Cgwa|Dgps|Ii|Iii)\b/g, (m) => m.toUpperCase())
    .replace(/\bUltratech\b/g, "UltraTech")
    .replace(/\b(Of|And|For|The|In|At|To|On|By|With)\b/g, (m) => m.toLowerCase())
    .replace(/^./, (m) => m.toUpperCase());

/** Mostly-capitals text to normal sentence case, keeping short acronyms (IBM, UNFC, MCR-2016, G1). */
const KEEP = /^(IBM|UNFC|MCR|MCDR|PMCP|FMCP|RMP|EIA|EMP|EC|CTO|CTE|NOC|CGWA|DGMS|DGPS|GST|PO|WO|SO|TPH|MTPA|UTCL|NDCW|G[1-4]|DD|BG|RCOM)$/;
function sentence(s: string) {
  const letters = s.replace(/[^A-Za-z]/g, "");
  if (!letters || (s.replace(/[^A-Z]/g, "").length / letters.length) < 0.6) return s.replace(/^./, (c) => c.toUpperCase());
  const out = s.toLowerCase().replace(/[a-z0-9-]+/gi, (w) => (KEEP.test(w.toUpperCase().replace(/-.*/, "")) ? w.toUpperCase() : w));
  return out
    .replace(/^./, (c) => c.toUpperCase())
    .replace(/([.!?]\s+)([a-z])/g, (_, a, b) => a + b.toUpperCase())
    .replace(/\bautocad\b/gi, "AutoCAD")
    .replace(/\bultratech\b/gi, "UltraTech")
    .replace(/\bindian bureau of mines\b/gi, "Indian Bureau of Mines")
    .replace(/\bregional controller of mines\b/gi, "Regional Controller of Mines")
    .replace(/\bmtpa\b/gi, "MTPA")
    // Place names: the word before "mine(s)" and after "at" / "village" / "district" gets a capital
    .replace(/\b(?:our|the|at|village|district|distt\.?)\s+([a-z]{3,})\b(?=\s+(?:mines?|site|plant)\b)|\b([a-z]{3,})(?=\s+mines?\b)/g, (m, a, b) => {
      const w = a ?? b;
      if (/^(our|the|both|said|these|other|captive|limestone|mining|existing|proposed|progressive|closure|final|open|opencast)$/.test(w)) return m;
      return m.replace(w, w.charAt(0).toUpperCase() + w.slice(1));
    });
}

/** "16.08.2025", "16/8/25", "16-08-2025", "16 Aug 2025" -> "2025-08-16" */
export function isoDate(s: string): string {
  const m = s.match(/(\d{1,2})[.\/-](\d{1,2})[.\/-](\d{2,4})/);
  if (m) {
    const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    const d = Number(m[1]), mo = Number(m[2]);
    if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  }
  const M = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  const n = s.match(/(\d{1,2})(?:st|nd|rd|th)?[\s.-]+([A-Za-z]{3,9})[\s.,-]+(\d{4})/);
  if (n) {
    const mo = M.indexOf(n[2].slice(0, 3).toLowerCase());
    if (mo >= 0) return `${n[3]}-${String(mo + 1).padStart(2, "0")}-${String(Number(n[1])).padStart(2, "0")}`;
  }
  return "";
}
const DATE = /\d{1,2}[.\/-]\d{1,2}[.\/-]\d{2,4}|\d{1,2}(?:st|nd|rd|th)?[\s.-]+[A-Za-z]{3,9}[\s.,-]+\d{4}/;
const AMOUNT = (s: string) => Number(s.replace(/[^\d.]/g, "")) || 0;
const GSTIN = /\b\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]\b/g;
const COMPANY = /\b(limited|ltd\.?|pvt\.?|private|industries|cement|mines|minerals|mining|udyog|corporation|company|enterprises?|works|llp|associates|exports|traders)\b/i;

/**
 * @param text     All text from the document (pdf text layer or OCR).
 * @param fileName The file's name: used for hints when the text is thin (scans).
 * @param us       Our own company, so it is never mistaken for the client.
 */
export function parseDocument(text: string, fileName: string, us: { name: string; gstin?: string; phone?: string; email?: string }): Extracted {
  const raw = text.replace(/\r/g, "");
  const lines = raw.split("\n").map((l) => tidy(l)).filter(Boolean);
  const all = lines.join("\n");
  const ourWords = (us.name || "mining 360").toLowerCase().replace(/services?/, "").trim();
  const ours = (l: string) => l.toLowerCase().includes(ourWords) || l.toLowerCase().includes("mining360") || (!!us.gstin && l.includes(us.gstin));
  const found: string[] = [];
  const fileHint = fileName.replace(/\.[a-z0-9]+$/i, "").replace(/[_]+/g, " ");

  // ---- Client block ----
  let start = -1;
  const LABEL = /^(company|buyer|bill\s*to|billed\s*to|customer|client|to,?|m\/s\.?|purchaser|party)\s*:?\s*$/i;
  for (let i = 0; i < lines.length - 1; i++) if (LABEL.test(lines[i]) && !ours(lines[i + 1])) { start = i + 1; break; }
  if (start < 0) {
    const inline = lines.findIndex((l) => /^(m\/s\.?|to|buyer|customer|bill\s*to)\s*[:.]?\s+\S/i.test(l) && !ours(l));
    if (inline >= 0) { lines[inline] = lines[inline].replace(/^(m\/s\.?|to|buyer|customer|bill\s*to)\s*[:.]?\s+/i, ""); start = inline; }
  }
  if (start < 0) start = lines.findIndex((l, i) => i < 80 && COMPANY.test(l) && !ours(l) && l.length < 80 && !/regd|registered|cin\b|gst/i.test(l));
  const client = { name: "", unit: "", contact: "", phone: "", email: "", gstin: "", address: "", city: "" };
  if (start >= 0) {
    client.name = title(
      lines[start]
        .replace(/^m\/s\.?\s*/i, "")
        .replace(/^[A-Za-z]{1,3}\s*[:;|]\s*/, "") // OCR noise before the name ("AE : ABC…")
        .replace(/\blimit[a-z0-9]{1,2}\b/i, "Limited")
        .replace(/\bpvt\.?\s*1td\b/i, "Pvt Ltd"),
    );
    const addr: string[] = [];
    for (let i = start + 1; i < Math.min(lines.length, start + 9); i++) {
      const l = lines[i];
      if (/^(phone|ph|tel|mobile|fax|contact|email|e-mail|gstin|pan|service\s+order|purchase\s+order|work\s+order|dear)/i.test(l)) break;
      if (/^india$/i.test(l)) continue;
      if (i === start + 1 && /\b(works|unit|plant|division|mines?|branch)\b/i.test(l) && !client.unit) { client.unit = title(l); continue; }
      addr.push(title(l));
      const pin = l.match(/^([A-Za-z .]+?)\s*[-,]?\s*(\d{6})\b/);
      if (pin) client.city = title(pin[1]);
    }
    client.address = addr
      .map((a) => a.replace(/[‘’'"`|{}~_]+/g, " ").replace(/^(?:[A-Za-z]{1,2}\s+)(?=[A-Z0-9])/, "").replace(/\s{2,}/g, " ").trim())
      .filter((a) => /[A-Za-z]{3}/.test(a) && !/^(tel|fax|e-?mail|work\s+order|purchase\s+order)/i.test(a))
      .join(", ");
    // contact details right after the client block
    const block = lines.slice(start, start + 16).filter((l) => !ours(l));
    for (const l of block) {
      const ph = l.match(/^(?:phone|ph|tel|mobile)\s*[:.\-]*\s*([+\d][\d\s-]{6,})/i);
      if (ph && !client.phone) client.phone = tidy(ph[1]);
      const c = l.match(/^contact(?:\s*person)?\s*[:.]?\s*(.+)/i);
      if (c && !client.contact) client.contact = title(c[1]);
    }
  }
  const emails = (all.match(/[\w.+-]+@[\w-]+\.[\w.-]+/g) ?? []).filter((e) => !/mining360/i.test(e) && (!us.email || e.toLowerCase() !== us.email.toLowerCase()));
  if (emails[0]) client.email = emails[0].toLowerCase();
  if (!client.contact) {
    // "Kind Attn: …", "Contact person: …", or the client's own person on the PO ("Requisitioner: …", "Indentor: …")
    const c = all.match(/(?:kind\s+attn|attention|contact\s+person|contact|requisitioner|indent(?:o|e)r|user\s+dept\.?\s+contact|engineer\s+in\s+charge)\s*[:.\-]+\s*(?:mr\.?|ms\.?|mrs\.?|shri|smt\.?)?\s*([A-Za-z][A-Za-z .]{2,40}?)(?=\s{2,}|\s*$|\s*\n|\s+(?:date|dept|section|e-?mail|phone|mobile)\b)/im);
    if (c) client.contact = title(c[1].trim());
  }
  // GSTIN: the one that isn't ours / not labelled as the vendor's
  for (const l of lines) {
    if (/vendor|supplier|our\s+gst|consultant/i.test(l) || ours(l)) continue;
    const g = l.match(GSTIN);
    if (g && g[0] !== us.gstin) { client.gstin = g[0]; break; }
  }
  if (client.name) found.push("client");

  // ---- Reference number and date ----
  // The first candidate that looks like a real number (has a digit), most specific pattern first
  const REFS = [
    /(?:service|purchase|work)\s+order\s*(?:no\.?|number|#)?\s*[:.\-]+\s*([A-Z0-9][A-Z0-9\/\-.]{3,})/gi,
    /\b(?:p\.?\s?o\.?|w\.?\s?o\.?|s\.?\s?o\.?|order|loi|contract)\s*(?:no\.?|number|#)\s*[:.\-]*\s*([A-Z0-9][A-Z0-9\/\-.]{3,})/gi,
    /\bref(?:erence)?\.?\s*(?:no\.?)?\s*[:.\-]+\s*([A-Z0-9][A-Z0-9\/\-.]{3,})/gi,
  ];
  let ref = "";
  for (const re of REFS) {
    for (const m of all.matchAll(re)) {
      const v = m[1].replace(/[.,\-]+$/, "");
      if (/\d/.test(v) && !/^\d{1,2}[.\/-]\d{1,2}[.\/-]\d{2,4}$/.test(v) && !(us.gstin && v.includes(us.gstin))) { ref = v; break; }
    }
    if (ref) break;
  }
  const out: Extracted = { client, ref, refDate: "", docType: "", service: "", scope: [], site: "", mineral: "", area: "", period: "", fee: 0, gst: 0, target: "", stages: [], found };
  if (out.ref) found.push("PO number");
  const dateLine = all.match(new RegExp(`(?:document|po|order|wo|so)\\s*date\\s*[:.-]?\\s*(${DATE.source})`, "i")) ?? all.match(new RegExp(`\\bdated?\\s*[:.-]?\\s*(${DATE.source})`, "i"));
  out.refDate = dateLine ? isoDate(dateLine[1]) : "";
  if (out.refDate) found.push("date");
  out.docType = /service\s+order/i.test(all) ? "Service order" : /work\s+order/i.test(all) ? "Work order" : /purchase\s+order|\bp\.?o\.?\b/i.test(all) ? "Purchase order" : /letter\s+of\s+intent|\bloi\b/i.test(all) ? "Letter of intent" : /quotation/i.test(all) ? "Quotation" : all.length > 200 ? "Document" : "";

  // ---- Money ----
  const total =
    all.match(/total\s+(?:value|amount|order\s+value|contract\s+value)[^:\n]*?:\s*(?:inr|rs\.?|₹)?\s*([\d,]+(?:\.\d+)?)/i) ??
    all.match(/(?:grand\s+total|net\s+amount|total\s+amount|order\s+value|basic\s+value|total)\s*(?:\(.*?\))?\s*[:=]?\s*(?:inr|rs\.?|₹)\s*([\d,]{4,}(?:\.\d+)?)/i) ??
    all.match(/(?:inr|rs\.?|₹)\s*([\d,]{5,}(?:\.\d+)?)\s*(?:\/-)?\s*(?:\(|only|excluding|plus|\+)/i);
  const igst = all.match(/(?:integrated\s+gst|[i1j]gst)\s*[:@\-]?\s*(\d{1,2}(?:\.\d+)?)\s*%/i);
  const cgst = all.match(/cgst\s*[:@\-]?\s*(\d{1,2}(?:\.\d+)?)\s*%/i), sgst = all.match(/(?:sgst|utgst)\s*[:@\-]?\s*(\d{1,2}(?:\.\d+)?)\s*%/i);
  const gst = all.match(/\bgst\s*(?:@|:|at|-)?\s*(\d{1,2}(?:\.\d+)?)\s*%/i);
  out.gst = igst ? Number(igst[1]) : cgst && sgst ? Number(cgst[1]) + Number(sgst[1]) : gst ? Number(gst[1]) : 0;
  if (out.gst) found.push("GST");
  // Line items: "… 1 AU 30.04.2025 160,000.00 160,000.00" — last amount on a line with a unit
  const items = lines
    .map((l) => l.match(/\b(?:au|nos?|ls|ea|job|lot|lump\s*sum|each|set)\b(.*?)(\d{1,3}(?:,\d{2,3})+\.\d{2}|\d{4,}\.\d{2})\s*$/i))
    .filter((m): m is RegExpMatchArray => !!m);
  const itemFee = Math.max(0, ...items.map((m) => AMOUNT(m[2])));
  // Tax amount ÷ rate gives the amount before tax ("IGST : 28800.00" at 18% = 1,60,000)
  const taxAmt = all.match(/(?:integrated\s+gst|[i1j]gst)\s*[:=]\s*(?:rs\.?|inr|₹)?\s*([\d,]+\.\d{2})/i);
  const fromTax = taxAmt && out.gst ? Math.round(AMOUNT(taxAmt[1]) / (out.gst / 100)) : 0;
  out.fee = total ? AMOUNT(total[1]) : itemFee && (!fromTax || Math.abs(itemFee - fromTax) / itemFee < 0.02) ? itemFee : fromTax || itemFee;
  if (out.fee) found.push("fee");
  const itemDate = items.map((m) => m[1].match(DATE)?.[0]).find(Boolean);

  // ---- Dates ----
  const done = all.match(new RegExp(`(?:completion\\s+(?:period|date)|target\\s+date|delivery\\s+(?:period|date|schedule)|due\\s+date|to\\s+be\\s+completed\\s+(?:by|on|before))\\s*[:.-]?\\s*(${DATE.source})`, "i"));
  const valid = all.match(new RegExp(`validity\\s*(?:period)?\\s*[:.-]?\\s*(?:${DATE.source})\\s*(?:-|to|–)\\s*(${DATE.source})`, "i"));
  out.target = done ? isoDate(done[1]) : valid ? isoDate(valid[1]) : itemDate && /delivery\s*date|completion/i.test(all) ? isoDate(itemDate) : "";
  if (out.target) found.push("target date");

  // ---- Payment stages ----
  const seen = new Set<string>();
  for (const l of lines) {
    const m = l.match(/(\d{1,3})\s*%\s*(?:payment\s+)?((?:after|on|against|advance|upon|at|with|as|of|before|within|in)\b.*)$/i) ?? l.match(/(\d{1,3})\s*%\s*(advance.*)$/i);
    if (!m) continue;
    const pct = Number(m[1]);
    if (!(pct > 0 && pct <= 100)) continue;
    const label = tidy(m[2]).replace(/[.;,]+$/, "").replace(/^./, (c) => c.toUpperCase());
    if (/gst|tds|tax|discount|penalty|interest|retention\s+money/i.test(label) && !/after|on/i.test(label.slice(0, 8))) continue;
    const key = pct + label.toLowerCase().replace(/[^a-z]/g, "").slice(0, 30);
    if (seen.has(key)) continue;
    seen.add(key);
    if (out.stages.reduce((s, x) => s + x.pct, 0) + pct > 100) break;
    out.stages.push({ pct, label });
  }
  if (out.stages.length) found.push("payment stages");

  // ---- What the work is ----
  const hay = all + "\n" + fileHint;
  const svc = SERVICES.find(([re]) => re.test(hay));
  let service = svc ? svc[1] : "";
  if (service === "Review of Mining Plan" && /progressive\s+mine\s+closure|\bpmcp\b/i.test(hay)) service = "Review of Mining Plan with PMCP";
  out.mineral = title(MINERALS.find((m) => new RegExp(`\\b${m}\\b`, "i").test(hay)) ?? "");
  const area = hay.match(/(\d+(?:\.\d+)?)\s*(ha|hect(?:are|ares)?)\b/i);
  out.area = area ? `${area[1]} ha` : "";
  const period = hay.match(/(?:for\s+(?:the\s+)?(?:year|period)s?\s*)(\d{4}\s*-\s*\d{2,4})/i);
  out.period = period ? period[1].replace(/\s+/g, "").replace(/^(\d{4})-\d{2}(\d{2})$/, "$1-$2") : "";
  // Mines named in the text ("OUR RAMPURA MINES", "DEVGARH MINE")
  const mines = [...new Set([...all.matchAll(/\b(?:our\s+|for\s+)?([A-Z][A-Za-z]{2,})\s+mines?\b/g)].map((m) => m[1]).filter((w) => !/^(our|the|of|for|both|in|mining|limestone|captive|said|these|all|other|from|progressive|closure|final|opencast|open|underground|proposed|existing|working|abandoned|leased?|such|any|each|your|their|its|plan|approved|operating|nearby|adjoining|bauxite|granite|marble|dolomite|bentonite)$/i.test(w)).map(title))].slice(0, 3);
  // Service location block
  const loc = all.match(/(?:service\s+location|site\s+location|place\s+of\s+(?:work|service)|work\s+location|location)\s*:\s*([^\n]+(?:\n\s*:\s*[^\n]+){0,4})/i);
  const locLines = loc ? loc[1].split("\n").map((l) => title(l.replace(/^\s*:\s*/, "").replace(/^unit:\s*/i, ""))).filter((l) => l && l.toLowerCase() !== client.name.toLowerCase()) : [];
  // File name words (for scans): drop numbers, codes and known words
  const fileWords = fileHint.split(/[\s\-]+/).filter((w) => /^[A-Za-z]{4,}$/.test(w) && !/^(fmcp|pmcp|mining|plan|final|closure|review|report|draft|copy|order|letter|scan|scanned|signed|mine|mines|lease)$/i.test(w) && !MINERALS.includes(w.toLowerCase())).map(title);
  out.site = mines.length ? mines.join(" & ") + (mines.length > 1 ? " Mines" : " Mine") : locLines.slice(0, 3).join(", ") || fileWords.join(" ");
  if (out.area && !out.site.includes(out.area)) out.site = [out.site, out.area].filter(Boolean).join(" · ");
  if (service) {
    const where = mines.length ? mines.join(" & ") : fileWords[0] ?? "";
    out.service = [service, [out.mineral, where].filter(Boolean).join(", ")].filter(Boolean).join(" – ") + (out.period ? ` (${out.period})` : "");
    found.push("service");
  } else {
    const desc = lines.find((l) => /preparation|survey|study|plan|clearance|consultan|services?\s+for/i.test(l) && l.length > 15 && l.length < 120 && !ours(l));
    out.service = desc ? title(desc) : "";
  }
  if (out.site) found.push("site");

  // ---- Scope: the first numbered points ----
  const pts: string[] = [];
  for (let i = 0; i < lines.length && pts.length < 6; i++) {
    const m = lines[i].match(/^(\d{1,2})[.)]\s*(.+)/);
    if (!m || Number(m[1]) !== pts.length + 1) continue;
    let s = m[2];
    for (let j = i + 1; j < lines.length && !/^\d{1,2}[.)]\s*[A-Za-z]/.test(lines[j]) && !/^-{5,}/.test(lines[j]) && !/^regd|^page\s*:/i.test(lines[j]) && j < i + 7; j++) s += " " + lines[j];
    s = sentence(tidy(s));
    pts.push(s.length > 260 ? s.slice(0, 257) + "…" : s);
  }
  // Keep numbered points only if they are about the work (not shipping / bank instructions)
  const WORK = /plan|mining|survey|report|submission|approv|study|estimat|prepar|inspection|liais|scrutiny|clearance|monitor|sampl|design|drawing|section|geolog|reserve|closure/i;
  out.scope = pts.filter((p) => WORK.test(p));
  const header = lines.find((l) => /(consultancy|consulting|professional)\s+services?\s+for|scope\s+of\s+work\s*[:\-]+\s*[A-Za-z]{3}|services?\s+for\s+(?:preparation|modification|review)/i.test(l));
  if (header) out.scope.unshift(sentence(header.replace(/^[^A-Za-z]+/, "").replace(/^[A-Za-z]\.(?=[A-Z])/, "").replace(/[^A-Za-z0-9).]+$/, "")));
  return out;
}

/** Notes for the project from what was read. */
export function notesFrom(x: Extracted, fileName: string) {
  const parts = [
    x.ref ? `Client ${x.docType ? x.docType.toLowerCase() : "PO"} ${x.ref}${x.refDate ? ` dated ${x.refDate.split("-").reverse().join(".")}` : ""}` : `From ${fileName}`,
    x.stages.length ? "Payment: " + x.stages.map((s) => `${s.pct}% ${s.label.charAt(0).toLowerCase()}${s.label.slice(1)}`).join("; ") : "",
    x.scope.length ? "Scope:\n" + x.scope.map((s, i) => `${i + 1}. ${s}`).join("\n") : "",
  ];
  return parts.filter(Boolean).join("\n");
}

/** Find the client this document is for among existing clients: GSTIN first, then name. */
export function matchClient<T extends { id: string; name: string; gstin?: string }>(x: Extracted, clients: T[]): T | undefined {
  if (x.client.gstin) {
    const g = clients.find((c) => c.gstin && c.gstin.toUpperCase() === x.client.gstin.toUpperCase());
    if (g) return g;
  }
  const norm = (s: string) => s.toLowerCase().replace(/\b(limited|ltd|pvt|private|the|m\/s|co|company|and|&)\b/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  const n = norm(x.client.name);
  if (!n) return undefined;
  const unit = norm(x.client.unit);
  const hits = clients.filter((c) => { const cn = norm(c.name); return cn && (cn.includes(n) || n.includes(cn)); });
  return hits.find((c) => unit && norm(c.name).includes(unit)) ?? hits[0];
}

/** The name to save a new client under: company plus unit, e.g. "ABC Cement Limited – XYZ Cement Works". */
export const clientNameFrom = (x: Extracted) => [x.client.name, x.client.unit].filter(Boolean).join(" – ");
