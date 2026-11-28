// npm run restore -- <backup.db> [--yes] — puts a backup made by `npm run backup` back in place of the database.
// Without --yes it only checks the backup and says what it would do. With --yes it first saves the current database as
// before-restore-<time>.db next to the backups (so a restore can itself be undone), then swaps the backup in.
// The app must be stopped: SQLite's write log (<db>-wal) beside the database means something still has it open.
// DB_FILE: the database to replace (default data/app.db; the PC-hosted site uses data/live/app.db).
// BACKUP_DIR: where the safety copy goes (default <db folder>/backups).
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const args = process.argv.slice(2);
const yes = args.includes("--yes");
const source = args.find((a) => !a.startsWith("--"));
const dbFile = path.resolve(process.env.DB_FILE || "data/app.db");
const dir = path.resolve(process.env.BACKUP_DIR || path.join(path.dirname(dbFile), "backups"));

function stop(message) {
  console.error(message);
  process.exit(1);
}

// Opens a database read-only and reports whether it's whole, how many tables and its newest migration.
function inspect(file) {
  const conn = new DatabaseSync(file, { readOnly: true });
  try {
    const integrity = Object.values(conn.prepare("PRAGMA integrity_check").get())[0];
    const tables = conn.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table'").get().n;
    const hasMigrations = conn.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'schema_migrations'").get();
    const migration = hasMigrations ? conn.prepare("SELECT MAX(id) AS n FROM schema_migrations").get().n : null;
    const listings = conn.prepare("SELECT 1 FROM sqlite_master WHERE name = 'listings'").get()
      ? conn.prepare("SELECT COUNT(*) AS n FROM listings").get().n : null;
    const users = conn.prepare("SELECT 1 FROM sqlite_master WHERE name = 'users'").get()
      ? conn.prepare("SELECT COUNT(*) AS n FROM users").get().n : null;
    return { integrity, tables, migration, listings, users };
  } finally {
    conn.close();
  }
}

const mb = (file) => `${(fs.statSync(file).size / 1048576).toFixed(1)} MB`;
const describe = (i) => `${i.tables} tables, migration ${i.migration ?? "none"}, ${i.listings ?? "?"} homes, ${i.users ?? "?"} people`;

if (!source) stop("Which backup? Usage: npm run restore -- data/backups/app-2026-11-25T03-30-00.db [--yes]");
const from = path.resolve(source);
if (!fs.existsSync(from)) stop(`No backup at ${from}`);
if (from === dbFile) stop("That's the live database itself. Pick a file from the backups folder.");

let backup;
try {
  backup = inspect(from);
} catch (err) {
  stop(`${from} isn't a readable SQLite database (${err.message}).`);
}
if (backup.integrity !== "ok") stop(`The backup failed its integrity check (${backup.integrity}). Pick another one.`);
if (backup.migration === null) stop("The backup has no schema_migrations table, so it isn't one of this app's databases.");

// A write log with something in it means the app (or another program) has the database open. Checked before this
// script opens it, because even a read-only look leaves a -shm file behind (so -shm alone proves nothing).
const wal = `${dbFile}-wal`;
if (fs.existsSync(wal) && fs.statSync(wal).size > 0) {
  stop("The database is open (its -wal write log has data). Stop the app first (npm run dev, npm start or npm run host).\n" +
    "If it's already stopped, it didn't close cleanly: run `npm run backup` once (which opens and closes it) and try again.");
}

console.log(`Backup:  ${from}\n         ${mb(from)}, ${describe(backup)}, integrity ok`);
const current = fs.existsSync(dbFile) ? inspect(dbFile) : null;
console.log(current ? `Current: ${dbFile}\n         ${mb(dbFile)}, ${describe(current)}` : `Current: ${dbFile} (doesn't exist yet)`);
if (current && current.migration !== null && backup.migration < current.migration) {
  console.log(`Note: the backup is from an older schema (${backup.migration} < ${current.migration}); the app adds the newer steps when it starts.`);
}

const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
const safety = path.join(dir, `before-restore-${stamp}.db`);
if (!yes) {
  console.log(`\nDry run. With --yes this would:\n  1. save the current database as ${safety}\n  2. put the backup in its place\n  3. check the result`);
  process.exit(0);
}

fs.mkdirSync(dir, { recursive: true });
if (current) {
  const conn = new DatabaseSync(dbFile);
  conn.exec(`VACUUM INTO '${safety.replace(/'/g, "''")}'`);
  conn.close();
  if (inspect(safety).integrity !== "ok") stop(`The safety copy ${safety} failed its check. Nothing was changed.`);
  console.log(`Saved the current database as ${safety}`);
}
// Copy beside the database first, then rename over it: a rename is all-or-nothing, so a failure never leaves half a file.
const temp = `${dbFile}.restoring`;
fs.copyFileSync(from, temp);
fs.renameSync(temp, dbFile);
// Side files left by this script's own looks belong to the old file; an empty log and the shared-memory index are
// rebuilt by SQLite on the next open.
for (const side of [`${dbFile}-shm`, wal]) {
  if (fs.existsSync(side) && (side.endsWith("-shm") || fs.statSync(side).size === 0)) fs.rmSync(side);
}
const after = inspect(dbFile);
if (after.integrity !== "ok") stop(`The restored database failed its check. The previous one is saved at ${safety}.`);
console.log(`Restored. ${dbFile}: ${mb(dbFile)}, ${describe(after)}, integrity ok.\nStart the app again.`);
