import { promises as fs } from "fs";
import path from "path";
import { normalizeDb, type Db } from "./types";

// All data lives in one JSON file next to the app, so it survives browser resets.
const DATA_DIR = path.join(process.cwd(), "data");
const DB_FILE = path.join(DATA_DIR, "db.json");
const BACKUP_DIR = path.join(DATA_DIR, "auto-backups");

export async function readDb(): Promise<Db> {
  try {
    return normalizeDb(JSON.parse(await fs.readFile(DB_FILE, "utf8")));
  } catch {
    return normalizeDb(null);
  }
}

async function save(db: Db): Promise<void> {
  await fs.mkdir(BACKUP_DIR, { recursive: true });
  // Keep one automatic backup per day of the previous state.
  try {
    const day = new Date().toISOString().slice(0, 10);
    const snap = path.join(BACKUP_DIR, `db-${day}.json`);
    await fs.access(snap).catch(() => fs.copyFile(DB_FILE, snap));
  } catch {
    /* first save: nothing to back up yet */
  }
  const tmp = DB_FILE + ".tmp";
  await fs.writeFile(tmp, JSON.stringify(normalizeDb(db), null, 1), "utf8");
  await fs.rename(tmp, DB_FILE);
}

// Writes go one at a time, so two saves arriving together can't interleave.
let queue: Promise<unknown> = Promise.resolve();
function serial<T>(job: () => Promise<T>): Promise<T> {
  const run = queue.then(job, job);
  queue = run.catch(() => undefined);
  return run;
}

export class StaleError extends Error {}

/**
 * Replace the whole database (the office app). `baseRev` is the version the client started from;
 * if someone else saved since then, nothing is written and StaleError is thrown.
 */
export function writeDb(db: Db, baseRev?: number): Promise<number> {
  return serial(async () => {
    const cur = await readDb();
    if (baseRev !== undefined && baseRev !== (cur.rev ?? 0)) throw new StaleError();
    const rev = (cur.rev ?? 0) + 1;
    await save({ ...db, rev });
    return rev;
  });
}

/** Change part of the database on the server (team and manager screens). */
export function mutateDb<T>(fn: (db: Db) => T): Promise<T> {
  return serial(async () => {
    const db = await readDb();
    const out = fn(db);
    db.rev = (db.rev ?? 0) + 1;
    await save(db);
    return out;
  });
}
