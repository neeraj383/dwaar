import crypto from "node:crypto";

// The team login (Part 35): a name and a code for our own team, beside the phone login. Both live only in the server's
// settings (.env.local): TEAM_LOGIN_NAME, and TEAM_LOGIN_HASH, a salted scrypt hash of the code ("scrypt:salt:hash",
// made by `node scripts/team-login.mjs <name> <code>`). The code itself is never stored or written into the code base.
// Without both settings the team login is switched off.

export function teamLoginEnabled(): boolean {
  return !!process.env.TEAM_LOGIN_NAME && /^scrypt:[0-9a-f]{32}:[0-9a-f]{128}$/.test(process.env.TEAM_LOGIN_HASH ?? "");
}

export function hashTeamCode(code: string, salt = crypto.randomBytes(16).toString("hex")): string {
  return `scrypt:${salt}:${crypto.scryptSync(code, salt, 64).toString("hex")}`;
}

// True only when both the name (any letter case) and the code match. Always does the full scrypt work, so a wrong
// name takes as long as a wrong code.
export function checkTeamLogin(name: string, code: string): boolean {
  if (!teamLoginEnabled()) return false;
  const [, salt, hash] = (process.env.TEAM_LOGIN_HASH as string).split(":");
  const got = crypto.scryptSync(code, salt, 64);
  const codeOk = crypto.timingSafeEqual(got, Buffer.from(hash, "hex"));
  const want = Buffer.from((process.env.TEAM_LOGIN_NAME as string).trim().toLowerCase());
  const given = Buffer.from(name.trim().toLowerCase());
  const nameOk = want.length === given.length && crypto.timingSafeEqual(want, given);
  return codeOk && nameOk;
}
