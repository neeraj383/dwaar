// npm run deploy -- --host <server-ip> [--setup --admin <10-digit mobile>] [--key <path>] [--pack-only]
//
//   --setup       first time only: prepares a fresh Ubuntu 24.04 server (deploy/setup-server.sh)
//   --admin       your mobile number, the site's first admin (needed with --setup)
//   --pack-only   just make and check the release file (nothing is uploaded)
//
// Packs the code (never data, secrets, labs or tools), double-checks the pack, uploads it over SSH, builds and
// switches on the server (deploy/release.sh, which rolls back by itself if the new release doesn't start),
// then checks the live site from here: keyless visits must be refused, the invite link must work.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : undefined; };
const flag = (name) => args.includes(`--${name}`);
const host = opt("host");
const key = opt("key") || path.join(os.homedir(), ".ssh", "dwaar_ed25519");
const admin = opt("admin");
const fail = (msg) => { console.error(`\n✗ ${msg}`); process.exit(1); };
// Windows' own tar (bsdtar) understands C:\ paths; Git's GNU tar would read "C:" as a remote host.
const WIN_TAR = "C:\\Windows\\System32\\tar.exe";
const TAR = process.platform === "win32" && fs.existsSync(WIN_TAR) ? WIN_TAR : "tar";

// Never packed: dependencies and builds (rebuilt on the server), data and secrets, test and lab folders.
const EXCLUDE = new Set(["node_modules", ".next", ".next-check", ".next-perf", ".check", ".check-perf", "data", "labs", ".tools",
  ".git", ".env", ".env.local", ".claude", "tsconfig.tsbuildinfo", "next-env.d.ts"]);

function pack() {
  // Every .next* folder is a build (dev, checks, test servers): rebuilt on the server, never packed.
  const entries = fs.readdirSync(root).filter((e) => !EXCLUDE.has(e) && !e.startsWith(".next") && !e.endsWith(".log") && !e.startsWith(".env"));
  const out = path.join(os.tmpdir(), `dwaar-release-${Date.now()}.tgz`);
  const r = spawnSync(TAR, ["-czf", out, ...entries], { cwd: root, encoding: "utf8" });
  if (r.status !== 0) fail(`Packing failed: ${r.stderr || r.error}`);
  const list = spawnSync(TAR, ["-tzf", out], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }).stdout.split(/\r?\n/).filter(Boolean);
  const bad = list.filter((f) => /(^|\/)\.env(\.|$)|\.db(-wal|-shm)?$|^data\/|^labs\/|^\.tools\/|node_modules\//.test(f));
  if (bad.length) { fs.rmSync(out, { force: true }); fail(`The pack would include private files: ${bad.slice(0, 5).join(", ")}`); }
  for (const must of ["package.json", "package-lock.json", "src/app/layout.tsx", "deploy/release.sh", "scripts/backup.mjs", "public/sw.js"]) {
    if (!list.includes(must) && !list.includes(`./${must}`)) { fs.rmSync(out, { force: true }); fail(`The pack is missing ${must}`); }
  }
  console.log(`✓ Packed ${list.length} files (${(fs.statSync(out).size / 1048576).toFixed(1)} MB), no data or secrets: ${out}`);
  return out;
}

function ssh(command, { capture = false } = {}) {
  const r = spawnSync("ssh", ["-i", key, "-o", "StrictHostKeyChecking=accept-new", "-o", "ConnectTimeout=15", `root@${host}`, command],
    { stdio: capture ? ["ignore", "pipe", "inherit"] : "inherit", encoding: "utf8" });
  if (r.status !== 0) fail(`Command on the server failed (exit ${r.status}): ${command.split("\n")[0]}`);
  return r.stdout ?? "";
}
function scp(from, to) {
  const r = spawnSync("scp", ["-i", key, "-o", "StrictHostKeyChecking=accept-new", "-r", from, `root@${host}:${to}`], { stdio: "inherit" });
  if (r.status !== 0) fail(`Upload failed: ${from}`);
}

const tarball = pack();
if (flag("pack-only")) { fs.rmSync(tarball, { force: true }); console.log("Pack-only run: nothing uploaded."); process.exit(0); }
if (!host || !/^[\w.-]+$/.test(host)) fail("Give the server address: npm run deploy -- --host 1.2.3.4");
if (!fs.existsSync(key)) fail(`No SSH key at ${key}. Make one with: ssh-keygen -t ed25519 -f "${key}" -C dwaar-deploy`);

if (flag("setup")) {
  if (!admin || !/^[6-9]\d{9}$/.test(admin)) fail("First-time setup needs your mobile number as the admin: --admin 98XXXXXXXX");
  console.log("==> Preparing the server (first time; takes about 5 minutes)");
  ssh("rm -rf /root/dwaar-deploy && mkdir -p /root/dwaar-deploy");
  scp(path.join(root, "deploy") + "/.", "/root/dwaar-deploy/");
  ssh(`chmod +x /root/dwaar-deploy/*.sh && DWAAR_ADMIN_PHONE=${admin} /root/dwaar-deploy/setup-server.sh`);
}

console.log("==> Uploading the release");
scp(tarball, "/root/dwaar-release.tgz");
fs.rmSync(tarball, { force: true });
scp(path.join(root, "deploy", "release.sh"), "/root/dwaar-release.sh");
ssh("chmod +x /root/dwaar-release.sh && /root/dwaar-release.sh /root/dwaar-release.tgz");

// Check the live site from outside.
const env = Object.fromEntries(ssh("grep -E '^(PUBLIC_URL|PREVIEW_KEY|WORKER_TOKEN)=' /etc/dwaar.env", { capture: true })
  .split(/\r?\n/).filter(Boolean).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]));
const site = env.PUBLIC_URL;
console.log(`==> Checking ${site} from this PC`);
let keyless = 0, withKey = 0;
for (let i = 0; i < 20; i++) {
  try {
    keyless = (await fetch(site + "/", { redirect: "manual", signal: AbortSignal.timeout(15000) })).status;
    withKey = (await fetch(`${site}/?key=${encodeURIComponent(env.PREVIEW_KEY)}`, { redirect: "manual", signal: AbortSignal.timeout(15000) })).status;
    if (keyless === 401 && withKey === 303) break;
  } catch { /* certificate still being issued */ }
  await new Promise((r) => setTimeout(r, 6000));
}
if (keyless !== 401 || withKey !== 303) fail(`The live site isn't answering as expected yet (no key: ${keyless}, with key: ${withKey}). Try again in a minute.`);
console.log(`\n✓ Live and private: ${site}\n  Invite link (share only with people you trust): ${site}/?key=${env.PREVIEW_KEY}\n`);
if (env.WORKER_TOKEN) {
  console.log(`  3D rooms: keep this running on the PC with the graphics card:\n  npm.cmd run gpu-worker -- --server ${site} --token ${env.WORKER_TOKEN}\n`);
}
