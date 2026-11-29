// node scripts/team-login.mjs <name> <code> — switches on the team login (Part 35) by writing TEAM_LOGIN_NAME and a
// salted scrypt hash of the code (TEAM_LOGIN_HASH) into .env.local. The code itself is never saved. Restart the dev
// server afterwards. For the PC-hosted or live site, put the same two lines in its settings instead.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const [name, code] = process.argv.slice(2);
if (!name || !code) { console.error("Usage: node scripts/team-login.mjs <name> <code>"); process.exit(1); }
if (code.length < 6) { console.error("Use a code of at least 6 characters (longer is safer)."); process.exit(1); }
const salt = crypto.randomBytes(16).toString("hex");
const hash = `scrypt:${salt}:${crypto.scryptSync(code, salt, 64).toString("hex")}`;
const file = path.resolve(import.meta.dirname, "..", ".env.local");
let env = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
env = env.split(/\r?\n/).filter((l) => !/^TEAM_LOGIN_(NAME|HASH)=/.test(l)).join("\n").replace(/\n*$/, "\n");
env += `TEAM_LOGIN_NAME=${name.trim().toLowerCase()}\nTEAM_LOGIN_HASH=${hash}\n`;
fs.writeFileSync(file, env);
console.log(`Team login switched on for "${name.trim().toLowerCase()}" in .env.local. Restart the dev server to use it.`);
