"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { makeCalc, type Calc } from "@/lib/calc";
import { normalizeDb, type Db } from "@/lib/types";
import { toast } from "./Notify";

interface Ctx {
  db: Db;
  calc: Calc;
  loaded: boolean;
  /** Apply a change to the latest data and save it. */
  update: (fn: (draft: Db) => void) => Promise<void>;
  /** Replace everything (restore a backup, load sample data, erase). */
  replace: (db: Db) => Promise<void>;
  /** Fetch the latest data from the server. */
  reload: () => Promise<void>;
}

const DbContext = createContext<Ctx | null>(null);

const toLogin = () => window.location.assign("/login");

async function fetchDb(): Promise<Db | null> {
  const res = await fetch("/api/db", { cache: "no-store" });
  if (res.status === 401) {
    toLogin();
    return null;
  }
  return normalizeDb(await res.json());
}

type Saved = { ok: true; rev: number } | { ok: false; stale: Db };
async function persist(db: Db, force = false): Promise<Saved> {
  const res = await fetch("/api/db" + (force ? "?force=1" : ""), { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(db) });
  if (res.status === 401) {
    toLogin();
    throw new Error("Please log in again");
  }
  const body = await res.json().catch(() => ({}));
  if (res.status === 409) return { ok: false, stale: normalizeDb(body.db) };
  if (!res.ok) throw new Error(body.error || "Save failed");
  return { ok: true, rev: body.rev };
}

export function DbProvider({ children }: { children: React.ReactNode }) {
  const [db, setDb] = useState<Db>(() => normalizeDb(null));
  const [loaded, setLoaded] = useState(false);
  const dbRef = useRef(db);
  dbRef.current = db;

  const reload = useCallback(async () => {
    try {
      const d = await fetchDb();
      if (d) setDb(d);
    } catch {
      toast("Could not load data. Is the Biz Sales 360 server running?", "error");
    }
  }, []);

  useEffect(() => {
    reload().finally(() => setLoaded(true));
    // Pick up entries the team made while this tab was in the background
    const onFocus = () => document.visibilityState === "visible" && reload();
    document.addEventListener("visibilitychange", onFocus);
    return () => document.removeEventListener("visibilitychange", onFocus);
  }, [reload]);

  const replace = useCallback(async (next: Db) => {
    const prev = dbRef.current;
    setDb(next);
    try {
      const r = await persist(next, true);
      if (r.ok) setDb({ ...next, rev: r.rev });
    } catch (e) {
      setDb(prev);
      toast("Could not save: " + (e as Error).message, "error");
    }
  }, []);

  const update = useCallback(async (fn: (draft: Db) => void) => {
    const prev = dbRef.current;
    let base = prev;
    // If someone else (a team member, the project manager) saved in between, redo the change on their latest data.
    for (let attempt = 0; attempt < 3; attempt++) {
      const draft: Db = structuredClone(base);
      fn(draft);
      setDb(draft);
      try {
        const r = await persist(draft);
        if (r.ok) {
          setDb({ ...draft, rev: r.rev });
          return;
        }
        base = r.stale;
      } catch (e) {
        setDb(prev);
        toast("Could not save: " + (e as Error).message, "error");
        return;
      }
    }
    setDb(base);
    toast("Could not save: the data kept changing. Please try again.", "error");
  }, []);

  const calc = useMemo(() => makeCalc(db), [db]);
  const value = useMemo(() => ({ db, calc, loaded, update, replace, reload }), [db, calc, loaded, update, replace, reload]);
  return <DbContext.Provider value={value}>{children}</DbContext.Provider>;
}

export function useDb() {
  const ctx = useContext(DbContext);
  if (!ctx) throw new Error("useDb must be used inside DbProvider");
  return ctx;
}
