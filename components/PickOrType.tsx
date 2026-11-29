"use client";

import { useEffect, useRef, useState } from "react";

/**
 * A real dropdown with every option listed, plus "Other…" to type something new.
 * (Replaces the browser's type-ahead boxes, which only show options matching what's already typed.)
 */
export function PickOrType({
  value, onChange, options, placeholder = "Choose…", otherLabel = "Other (type your own)…", maxLength = 80,
}: {
  value: string;
  onChange: (v: string) => void;
  options: string[];
  placeholder?: string;
  otherLabel?: string;
  maxLength?: number;
}) {
  const list = [...new Set(options.filter(Boolean))];
  const known = !value || list.includes(value);
  const [typing, setTyping] = useState(!known);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { if (typing) input.current?.focus(); }, [typing]);
  // A value that came from outside (e.g. editing an old entry) and isn't in the list: show it as typed
  useEffect(() => { if (value && !list.includes(value)) setTyping(true); }, [value]); // eslint-disable-line react-hooks/exhaustive-deps

  if (typing) {
    return (
      <div className="pot">
        <input ref={input} value={value} maxLength={maxLength} placeholder="Type it here" onChange={(e) => onChange(e.target.value)} />
        <button type="button" className="link pot-back" onClick={() => { setTyping(false); if (!list.includes(value)) onChange(""); }}>Pick from list</button>
      </div>
    );
  }
  return (
    <select
      value={value}
      onChange={(e) => {
        if (e.target.value === "__other") { setTyping(true); onChange(""); }
        else onChange(e.target.value);
      }}
    >
      <option value="">{placeholder}</option>
      {list.map((o) => <option key={o} value={o}>{o}</option>)}
      <option value="__other">{otherLabel}</option>
    </select>
  );
}
