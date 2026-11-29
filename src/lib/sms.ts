// Login codes by SMS through MSG91 (Part 24). Used only when OTP_MODE=sms; dev mode shows the code on screen.
//
// India requires every business SMS to use a template registered on DLT. Set this up once in MSG91:
//   1. Register the sender ID and the template on a DLT portal, for example
//      "Your Moovin login code is ##otp##. It expires in 5 minutes. Never share it. - MOOVIN"
//   2. Add the template in MSG91 (Flow) with its DLT template ID; copy MSG91's template_id.
//   3. Set MSG91_AUTH_KEY and MSG91_TEMPLATE_ID (and MSG91_OTP_VAR if the variable isn't called "otp").
// The request shape is kept in buildOtpSms() (pure) so the tests can check it without sending anything.

export type SmsRequest = { url: string; headers: Record<string, string>; body: string };

export type SmsEnv = { MSG91_AUTH_KEY?: string; MSG91_TEMPLATE_ID?: string; MSG91_OTP_VAR?: string; MSG91_URL?: string };

export function smsConfigProblems(env: SmsEnv): string[] {
  const p: string[] = [];
  if (!env.MSG91_AUTH_KEY) p.push("OTP_MODE=sms needs MSG91_AUTH_KEY (from the MSG91 dashboard).");
  if (!env.MSG91_TEMPLATE_ID) p.push("OTP_MODE=sms needs MSG91_TEMPLATE_ID (the DLT-approved login-code template).");
  return p;
}

// e164 is "+91XXXXXXXXXX"; MSG91 wants "91XXXXXXXXXX".
export function buildOtpSms(e164: string, code: string, env: SmsEnv): SmsRequest {
  const mobile = e164.replace(/^\+/, "");
  if (!/^91[6-9]\d{9}$/.test(mobile)) throw new Error("Not an Indian mobile number");
  if (!/^\d{6}$/.test(code)) throw new Error("A login code has 6 digits");
  return {
    url: env.MSG91_URL || "https://control.msg91.com/api/v5/flow",
    headers: { authkey: env.MSG91_AUTH_KEY ?? "", "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      template_id: env.MSG91_TEMPLATE_ID,
      short_url: "0",
      recipients: [{ mobiles: mobile, [env.MSG91_OTP_VAR || "otp"]: code }],
    }),
  };
}

// MSG91 answers 200 with { type: "success" | "error", message }.
export function smsAccepted(status: number, body: unknown): boolean {
  return status >= 200 && status < 300 && (body as { type?: string } | null)?.type === "success";
}

// Sends the code. Throws with a short reason (never the code) when MSG91 refuses or can't be reached in 10 s.
export async function sendOtpSms(e164: string, code: string, env: SmsEnv = process.env as SmsEnv, fetcher: typeof fetch = fetch): Promise<void> {
  const req = buildOtpSms(e164, code, env);
  const res = await fetcher(req.url, { method: "POST", headers: req.headers, body: req.body, signal: AbortSignal.timeout(10_000) });
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    /* not JSON */
  }
  if (!smsAccepted(res.status, body)) {
    const why = (body as { message?: string } | null)?.message ?? `HTTP ${res.status}`;
    throw new Error(`MSG91 refused the SMS: ${String(why).slice(0, 200)}`);
  }
}
