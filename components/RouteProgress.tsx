"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

/**
 * Thin bar across the top while moving between pages. Starts when a link is clicked and finishes when
 * the new page shows. (It only listens to clicks: it never touches the browser history, which Next.js owns.)
 */
export default function RouteProgress() {
  const path = usePathname();
  const [state, setState] = useState<"idle" | "running" | "done">("idle");
  const last = useRef(path);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as HTMLElement).closest("a");
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin || url.pathname === location.pathname) return;
      setState("running");
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);

  useEffect(() => {
    if (path === last.current) return;
    last.current = path;
    setState("done");
    const t = setTimeout(() => setState("idle"), 350);
    return () => clearTimeout(t);
  }, [path]);

  // Safety: never leave the bar running for more than 8 seconds
  useEffect(() => {
    if (state !== "running") return;
    const t = setTimeout(() => setState("idle"), 8000);
    return () => clearTimeout(t);
  }, [state]);

  return <div className={"route-bar " + state} aria-hidden />;
}
