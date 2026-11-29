// Updates on WhatsApp through Meta's WhatsApp Cloud API (Part 24). Used only when WHATSAPP_MODE=cloud and only for
// people who switched WhatsApp updates on; otherwise the update is printed to the server console ([whatsapp:dev]).
//
// Business-started messages must use a template Meta has approved. Set this up once in WhatsApp Manager:
//   1. A template named "dwaar_update" (category Utility, English) with the body
//      "{{1}}\n\n{{2}}\n\nYou're getting this because you turned on WhatsApp updates on Moovin."
//   2. Set WHATSAPP_TOKEN (a permanent system-user token), WHATSAPP_PHONE_NUMBER_ID, and if different
//      WHATSAPP_TEMPLATE and WHATSAPP_LANG (default "en").
// Template values may not hold new lines, tabs or more than 4 spaces in a row, so the text is flattened.

export type WhatsAppEnv = {
  WHATSAPP_TOKEN?: string; WHATSAPP_PHONE_NUMBER_ID?: string; WHATSAPP_TEMPLATE?: string; WHATSAPP_LANG?: string;
  WHATSAPP_API?: string;
};

export type WhatsAppRequest = { url: string; headers: Record<string, string>; body: string };

export function whatsappMode(env: { WHATSAPP_MODE?: string } = process.env as { WHATSAPP_MODE?: string }): "dev" | "cloud" {
  return env.WHATSAPP_MODE === "cloud" ? "cloud" : "dev";
}

export function whatsappConfigProblems(env: WhatsAppEnv): string[] {
  const p: string[] = [];
  if (!env.WHATSAPP_TOKEN) p.push("WHATSAPP_MODE=cloud needs WHATSAPP_TOKEN (a permanent token from Meta Business).");
  if (!/^\d+$/.test(env.WHATSAPP_PHONE_NUMBER_ID ?? "")) p.push("WHATSAPP_MODE=cloud needs WHATSAPP_PHONE_NUMBER_ID (digits, from WhatsApp Manager).");
  return p;
}

// One line, no tabs, no long runs of spaces, at most `max` characters.
export function flatten(text: string, max: number): string {
  const one = text.replace(/[\r\n\t]+/g, " · ").replace(/ {2,}/g, " ").replace(/( · )+/g, " · ").trim();
  return one.length > max ? one.slice(0, max - 1) + "…" : one;
}

export function buildWhatsAppUpdate(e164: string, title: string, details: string, env: WhatsAppEnv): WhatsAppRequest {
  const to = e164.replace(/^\+/, "");
  if (!/^91[6-9]\d{9}$/.test(to)) throw new Error("Not an Indian mobile number");
  return {
    url: `${env.WHATSAPP_API || "https://graph.facebook.com/v21.0"}/${env.WHATSAPP_PHONE_NUMBER_ID}/messages`,
    headers: { authorization: `Bearer ${env.WHATSAPP_TOKEN ?? ""}`, "content-type": "application/json" },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to,
      type: "template",
      template: {
        name: env.WHATSAPP_TEMPLATE || "dwaar_update",
        language: { code: env.WHATSAPP_LANG || "en" },
        components: [{
          type: "body",
          parameters: [
            { type: "text", text: flatten(title, 200) || "Update" },
            { type: "text", text: flatten(details, 800) || "Open Moovin to see it." },
          ],
        }],
      },
    }),
  };
}

// Sends one update. Throws with Meta's short reason when it's refused or takes over 10 s.
export async function sendWhatsAppUpdate(
  e164: string, title: string, details: string, env: WhatsAppEnv = process.env as WhatsAppEnv, fetcher: typeof fetch = fetch,
): Promise<void> {
  const req = buildWhatsAppUpdate(e164, title, details, env);
  const res = await fetcher(req.url, { method: "POST", headers: req.headers, body: req.body, signal: AbortSignal.timeout(10_000) });
  if (res.ok) return;
  let why = `HTTP ${res.status}`;
  try {
    why = ((await res.json()) as { error?: { message?: string } }).error?.message ?? why;
  } catch {
    /* not JSON */
  }
  throw new Error(`WhatsApp refused the update: ${why.slice(0, 200)}`);
}
