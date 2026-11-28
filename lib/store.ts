import * as local from "./store-local";
import * as cloud from "./store-supabase";
import { supabaseOn } from "./supabase";
import type { Db } from "./types";

/** Where the data lives: Supabase when it's set up in .env.local, otherwise the data folder on this computer. */
export const storage = supabaseOn ? "supabase" : "local";

export const readDb = (): Promise<Db> => (supabaseOn ? cloud.readDb() : local.readDb());
export const writeDb = (db: Db, baseRev?: number): Promise<number> => (supabaseOn ? cloud.writeDb(db, baseRev) : local.writeDb(db, baseRev));
export const mutateDb = <T>(fn: (db: Db) => T): Promise<T> => (supabaseOn ? cloud.mutateDb(fn) : local.mutateDb(fn));

/** Either store's "someone saved first" error. */
export const isStale = (e: unknown) => e instanceof local.StaleError || e instanceof cloud.StaleError;
