"use client";

import { useEffect, useState } from "react";
import { toast } from "./Notify";
import { ACCENTS, DEFAULTS, loadAppearance, saveAppearance, type Appearance } from "@/lib/appearance";

/** Settings › Appearance: colour, density, text size, sidebar and start page. Saved on this computer, applied at once. */
export function AppearanceSettings() {
  const [a, setA] = useState<Appearance>(DEFAULTS);
  useEffect(() => setA(loadAppearance()), []);
  const set = <K extends keyof Appearance>(k: K, v: Appearance[K]) => {
    // build on what was saved last, so quick clicks never undo each other
    const next = { ...loadAppearance(), [k]: v };
    saveAppearance(next);
    setA(next);
  };
  const Seg = <K extends keyof Appearance>({ k, options }: { k: K; options: [Appearance[K], string, string?][] }) => (
    <div className="ap-seg">
      {options.map(([v, label, hint]) => (
        <button key={String(v)} type="button" className={a[k] === v ? "on" : ""} onClick={() => set(k, v)}>
          <b>{label}</b>
          {hint && <small>{hint}</small>}
        </button>
      ))}
    </div>
  );

  return (
    <div className="panel">
      <h3>Appearance <small>Saved on this computer, so everyone can set their own</small></h3>
      <div className="pad ap">
        <section>
          <div className="ap-label"><b>Accent colour</b><span>Buttons, links, highlights and the menu</span></div>
          <div className="ap-swatches">
            {Object.entries(ACCENTS).map(([k, [label, main, soft]]) => (
              <button key={k} type="button" className={"ap-swatch" + (a.accent === k ? " on" : "")} onClick={() => set("accent", k)} title={label}>
                <span className="ap-dot" style={{ background: main, boxShadow: `0 0 0 4px ${soft}` }} />
                <small>{label}</small>
              </button>
            ))}
          </div>
        </section>

        <section>
          <div className="ap-label"><b>Density</b><span>How much fits on the screen</span></div>
          <Seg k="density" options={[["comfortable", "Comfortable", "More space"], ["compact", "Compact", "More rows"]]} />
        </section>

        <section>
          <div className="ap-label"><b>Text size</b><span>For laptops, big screens or easier reading</span></div>
          <Seg k="text" options={[["small", "Small"], ["normal", "Normal"], ["large", "Large"]]} />
        </section>

        <section>
          <div className="ap-label"><b>Menu</b><span>Colour of the left menu</span></div>
          <Seg k="sidebar" options={[["light", "Light"], ["dark", "Dark"]]} />
        </section>

        <section>
          <div className="ap-label"><b>Main buttons</b><span>“Save”, “+ New” and other main buttons</span></div>
          <Seg k="buttons" options={[["soft", "Light accent", "Standard"], ["accent", "Solid accent"], ["dark", "Dark"]]} />
        </section>

        <section>
          <div className="ap-label"><b>Open on</b><span>The page you see after logging in</span></div>
          <Seg k="start" options={[["/", "Home"], ["/orders", "Projects"], ["/invoices", "Invoices"], ["/clients", "Clients"]]} />
        </section>

        <div className="ap-foot">
          <button className="btn ghost" onClick={() => { setA(DEFAULTS); saveAppearance(DEFAULTS); toast("Back to the standard look"); }}>Reset to standard</button>
        </div>
      </div>
    </div>
  );
}
