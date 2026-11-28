import "server-only";
import fs from "node:fs";
import path from "node:path";
import { db } from "./db";
import { tourRoot } from "./images";
import { storageRoot } from "./uploads";
import { workerHeartbeat } from "./jobs";

// What /admin/system shows (Part 23): the database, the job queue, the worker's pulse, disk use and backups.
// Folder sizes walk the disk, so they're worked out at most once every 5 minutes.

export type FileInfo = { bytes: number; files: number };
export type Backup = { name: string; bytes: number; at: string };

type G = typeof globalThis & { __diskCache?: { at: number; uploads: FileInfo; tours: FileInfo } };

function dbFile(): string {
  return path.resolve(process.cwd(), process.env.DB_FILE || "data/app.db");
}

function fileSize(file: string): number {
  try {
    return fs.statSync(file).size;
  } catch {
    return 0;
  }
}

// Adds up every file under a folder (no symlinks followed). A missing folder is 0.
export function folderSize(dir: string): FileInfo {
  const out = { bytes: 0, files: 0 };
  const stack = [dir];
  while (stack.length) {
    const d = stack.pop()!;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(d, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of entries) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) stack.push(p);
      else if (e.isFile()) {
        out.bytes += fileSize(p);
        out.files += 1;
      }
    }
  }
  return out;
}

function diskUse(): { uploads: FileInfo; tours: FileInfo; checkedAt: number } {
  const g = globalThis as G;
  if (!g.__diskCache || Date.now() - g.__diskCache.at > 5 * 60_000) {
    g.__diskCache = { at: Date.now(), uploads: folderSize(storageRoot()), tours: folderSize(tourRoot()) };
  }
  return { uploads: g.__diskCache.uploads, tours: g.__diskCache.tours, checkedAt: g.__diskCache.at };
}

// The newest copies made by `npm run backup` (data/backups or BACKUP_DIR).
export function backups(limit = 5): Backup[] {
  const dir = path.resolve(process.env.BACKUP_DIR || path.join(path.dirname(dbFile()), "backups"));
  let names: string[];
  try {
    names = fs.readdirSync(dir).filter((n) => n.endsWith(".db"));
  } catch {
    return [];
  }
  return names
    .map((name) => {
      const st = fs.statSync(path.join(dir, name));
      return { name, bytes: st.size, at: st.mtime.toISOString() };
    })
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, limit);
}

export type JobCount = { type: string; status: string; n: number };
export type FailedJob = { id: number; type: string; attempts: number; error: string | null; updated_at: string };

export function systemHealth() {
  const conn = db();
  const file = dbFile();
  const tables = (conn.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE type = 'table'").get() as { n: number }).n;
  const migration = (conn.prepare("SELECT MAX(id) n FROM schema_migrations").get() as { n: number }).n;
  const integrity = (conn.prepare("PRAGMA quick_check").get() as { quick_check: string }).quick_check;
  const jobCounts = (conn.prepare("SELECT type, status, COUNT(*) n FROM jobs GROUP BY type, status ORDER BY type, status").all() as JobCount[])
    .map((r) => ({ ...r }));
  const failedJobs = (conn
    .prepare("SELECT id, type, attempts, error, updated_at FROM jobs WHERE status = 'failed' ORDER BY updated_at DESC LIMIT 10")
    .all() as FailedJob[]).map((r) => ({ ...r }));
  const errorsToday = (conn
    .prepare("SELECT COALESCE(SUM(count), 0) n FROM error_log WHERE last_at > ?")
    .get(new Date(Date.now() - 86_400_000).toISOString()) as { n: number }).n;
  return {
    database: { bytes: fileSize(file), walBytes: fileSize(`${file}-wal`), tables, migration, integrity },
    jobCounts,
    failedJobs,
    errorsToday,
    worker: workerHeartbeat(),
    disk: diskUse(),
    backups: backups(),
    node: process.version,
    uptimeSec: Math.round(process.uptime()),
    memoryMb: Math.round(process.memoryUsage().rss / 1_048_576),
  };
}

export function sizeLabel(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1_048_576) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1_073_741_824) return `${(bytes / 1_048_576).toFixed(1)} MB`;
  return `${(bytes / 1_073_741_824).toFixed(2)} GB`;
}
