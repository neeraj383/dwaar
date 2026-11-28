// node scripts/backup.mjs — a consistent copy of the database (safe while the app is running), kept for 14 days.
// On the server it runs nightly from dwaar-backup.timer. Uses SQLite's own VACUUM INTO (a clean, compact copy).
// DB_FILE: the live database (default data/app.db). BACKUP_DIR: where copies go (default data/backups).
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const KEEP_DAYS = Number(process.env.BACKUP_KEEP_DAYS || 14);
const dbFile = path.resolve(process.env.DB_FILE || "data/app.db");
const dir = path.resolve(process.env.BACKUP_DIR || path.join(path.dirname(dbFile), "backups"));
if (!fs.existsSync(dbFile)) {
  console.error(`No database at ${dbFile}`);
  process.exit(1);
}
fs.mkdirSync(dir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
const out = path.join(dir, `app-${stamp}.db`);
const db = new DatabaseSync(dbFile);
db.exec(`VACUUM INTO '${out.replace(/'/g, "''")}'`);
db.close();
// Quick sanity check of the copy, then drop copies older than KEEP_DAYS.
const check = new DatabaseSync(out, { readOnly: true });
const ok = check.prepare("PRAGMA integrity_check").get();
const tables = check.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table'").get();
check.close();
if (Object.values(ok)[0] !== "ok") {
  console.error(`Backup ${out} failed its integrity check`);
  process.exit(1);
}
let removed = 0;
for (const f of fs.readdirSync(dir)) {
  const p = path.join(dir, f);
  if (/^app-.*\.db$/.test(f) && Date.now() - fs.statSync(p).mtimeMs > KEEP_DAYS * 86_400_000) { fs.rmSync(p); removed++; }
}
console.log(`Backed up to ${out} (${(fs.statSync(out).size / 1048576).toFixed(1)} MB, ${tables.n} tables, integrity ok); removed ${removed} old copies.`);
