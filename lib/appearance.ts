/*
 * Look-and-feel choices, saved on this computer (each person can set their own).
 * Applied to <html> as CSS variables and data attributes, before the page draws.
 */

export interface Appearance {
  accent: string;
  density: "comfortable" | "compact";
  text: "small" | "normal" | "large";
  sidebar: "light" | "dark";
  buttons: "soft" | "accent" | "dark";
  start: "/" | "/orders" | "/invoices" | "/clients";
}

export const DEFAULTS: Appearance = { accent: "teal", density: "comfortable", text: "normal", sidebar: "light", buttons: "soft", start: "/" };

/** [label, main, soft background, border, tint, "r, g, b", darker] */
export const ACCENTS: Record<string, [string, string, string, string, string, string, string]> = {
  teal: ["Teal", "#0f766e", "#e6f4f2", "#b2dfdb", "#f0fdfa", "15, 118, 110", "#0b5d56"],
  logo: ["Mining green", "#4d7c0f", "#eef5e3", "#cfe3ad", "#f7fbf0", "77, 124, 15", "#3d630c"],
  blue: ["Blue", "#1d4ed8", "#e8effd", "#bfd0f7", "#f3f7fe", "29, 78, 216", "#173eac"],
  indigo: ["Indigo", "#4338ca", "#ecebfb", "#c7c4f0", "#f6f5fe", "67, 56, 202", "#3730a3"],
  green: ["Green", "#15803d", "#e7f4ec", "#b6dfc4", "#f2faf5", "21, 128, 61", "#116632"],
  orange: ["Orange", "#c2410c", "#fbeee6", "#f3c9b1", "#fef7f2", "194, 65, 12", "#9a340a"],
  rose: ["Rose", "#be123c", "#fbe8ec", "#f2bccb", "#fef5f7", "190, 18, 60", "#981030"],
  slate: ["Graphite", "#334155", "#eef1f5", "#cbd5e1", "#f6f8fa", "51, 65, 85", "#1e293b"],
};

const KEY = "bs360.appearance";

export function loadAppearance(): Appearance {
  try {
    return { ...DEFAULTS, ...(JSON.parse(localStorage.getItem(KEY) || "{}") as Partial<Appearance>) };
  } catch {
    return DEFAULTS;
  }
}

export function applyAppearance(a: Appearance) {
  const root = document.documentElement;
  const c = ACCENTS[a.accent] ?? ACCENTS.teal;
  root.style.setProperty("--brand", c[1]);
  root.style.setProperty("--brand-soft", c[2]);
  root.style.setProperty("--brand-line", c[3]);
  root.style.setProperty("--brand-tint", c[4]);
  root.style.setProperty("--brand-rgb", c[5]);
  root.style.setProperty("--brand-strong", c[6]);
  root.dataset.density = a.density;
  root.dataset.text = a.text;
  root.dataset.sidebar = a.sidebar;
  root.dataset.buttons = a.buttons;
}

export function saveAppearance(a: Appearance) {
  try { localStorage.setItem(KEY, JSON.stringify(a)); } catch {}
  applyAppearance(a);
}

/** Tiny script for <head>: applies the saved look before the first paint (no flash). */
export const BOOT_SCRIPT = `(function(){try{var a=JSON.parse(localStorage.getItem(${JSON.stringify(KEY)})||"{}");var A=${JSON.stringify(
  Object.fromEntries(Object.entries(ACCENTS).map(([k, v]) => [k, v.slice(1)])),
)};var c=A[a.accent];var r=document.documentElement;if(c){var n=["--brand","--brand-soft","--brand-line","--brand-tint","--brand-rgb","--brand-strong"];for(var i=0;i<n.length;i++)r.style.setProperty(n[i],c[i]);}r.dataset.density=a.density||"comfortable";r.dataset.text=a.text||"normal";r.dataset.sidebar=a.sidebar||"light";r.dataset.buttons=a.buttons||"soft";}catch(e){}})();`;
