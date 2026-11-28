// Refuses to start a production server that would be unsafe on the internet (Part 16).
// Pure (env in, problems out) so the tests can check every rule; src/instrumentation.ts calls it at startup.
import { smsConfigProblems } from "./sms.ts";
import { whatsappConfigProblems } from "./whatsapp.ts";

const EXAMPLE_SECRETS = new Set(["change-me-to-a-long-random-string"]);

function isLocal(url: string): boolean {
  try {
    const h = new URL(url).hostname;
    return h === "localhost" || h === "127.0.0.1" || h === "[::1]";
  } catch {
    return false;
  }
}

export function productionProblems(env: Record<string, string | undefined>): string[] {
  if (env.NODE_ENV !== "production") return [];
  const problems: string[] = [];
  const secret = env.AUTH_SECRET ?? "";
  if (secret.length < 32 || EXAMPLE_SECRETS.has(secret)) {
    problems.push("AUTH_SECRET must be a long random string (32+ characters), not the example value.");
  }
  const publicUrl = env.PUBLIC_URL ?? "";
  const local = isLocal(publicUrl);
  if (!publicUrl) problems.push("PUBLIC_URL must be set to the site's address (for example https://1-2-3-4.sslip.io).");
  else if (!local && !publicUrl.startsWith("https://")) {
    problems.push("PUBLIC_URL must start with https:// (phones only allow the camera on secure sites).");
  }
  // In dev mode the login screen shows the OTP code, so an open public site would let anyone log in as anyone.
  // Allowed only for a local test run, or behind the invite-only preview key.
  const devOtp = (env.OTP_MODE ?? "dev") !== "sms";
  const key = env.PREVIEW_KEY ?? "";
  if (devOtp && !local && key.length < 16) {
    problems.push("Login codes are shown on screen (OTP_MODE=dev). Set PREVIEW_KEY (16+ characters) to keep the site invite-only, or connect real SMS (OTP_MODE=sms).");
  }
  if (key && key.length < 16) problems.push("PREVIEW_KEY is too short: use 16+ random characters.");
  // The sample admin number is public (it's in the docs and the sample data): never an admin on a real site.
  if ((env.ADMIN_PHONES ?? "").split(",").map((p) => p.trim()).includes("9000000001") && !local) {
    problems.push("ADMIN_PHONES still has the sample number 9000000001. Put your own mobile number there.");
  }
  if (env.SEED_SAMPLE_DATA === "1" && !local) {
    problems.push("SEED_SAMPLE_DATA=1 would show sample homes and a sample admin on a public site. Remove it.");
  }
  if (env.THREED_MODE === "remote" && (env.WORKER_TOKEN ?? "").length < 32) {
    problems.push("THREED_MODE=remote needs WORKER_TOKEN: 32+ random characters, the same on the GPU worker.");
  }
  // Part 24: real messages need their account details, or nobody could log in / updates would silently fail.
  if (env.OTP_MODE === "sms") problems.push(...smsConfigProblems(env));
  if (env.WHATSAPP_MODE === "cloud") problems.push(...whatsappConfigProblems(env));
  if (env.PUSH_MODE === "dev" && !local) problems.push("PUSH_MODE=dev only prints notifications. Remove it on a real site.");
  return problems;
}
