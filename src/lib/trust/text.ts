// Text checks for the fake-listing rules. Pure (no imports) so tests can run them directly.

// Asking for money before a visit is the most common rental scam in India.
const PAYMENT = [
  /\btoken\s*(amount|money|advance|payment)?\b/i,
  /\b(pay|send|transfer)\w*\s+(the\s+)?(advance|deposit|booking|money|amount)\b.{0,40}\b(before|first|to\s+book|to\s+confirm)/i,
  /\badvance\s+(payment|amount)\b/i,
  /\bbooking\s+(amount|fee|charges?)\b/i,
  /\b(google\s?pay|gpay|phone\s?pe|paytm)\b/i,
  /\bupi\s*(id)?\b/i,
  /\b[\w.-]{2,}@(ok(sbi|axis|icici|hdfcbank)|ybl|paytm|upi|apl|ibl|axl)\b/i,
];

// Returns the first payment phrase found, or null.
export function paymentWords(text: string): string | null {
  for (const re of PAYMENT) {
    const m = text.match(re);
    if (m) return m[0].trim();
  }
  return null;
}

const PHONE = /(?<!\d)(?:(?:\+|00)?91[\s.-]*|0[\s.-]*)?[6-9](?:[\s.-]*\d){9}(?!\d)/;
const EMAIL = /\b[\w.+-]+@[\w-]+\.[a-z]{2,}\b/i;
const LINK = /\b(?:https?:\/\/|www\.)\S+|\b[\w-]+\.(?:com|in|net|org|co|link|ly|me)\/\S*/i;
const WHATSAPP_ME = /\b(whats\s?app|wa\.me|call)\s+(me|us|on)\b/i;

// Contact details in a listing's text, which should go through our chat instead. Returns what was found, or null.
export function contactInText(text: string): "phone number" | "email address" | "web link" | "WhatsApp/call request" | null {
  if (PHONE.test(text)) return "phone number";
  if (EMAIL.test(text)) return "email address";
  if (LINK.test(text)) return "web link";
  if (WHATSAPP_ME.test(text)) return "WhatsApp/call request";
  return null;
}

export function median(values: number[]): number | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
}

// Rent far below similar homes nearby is a classic bait listing.
export const LOW_RENT_SHARE = 0.5; // flagged under half the typical rent
export const MIN_COMPARABLES = 3;

export function isSuspiciouslyCheap(monthly: number, comparables: number[]): { median: number } | null {
  if (comparables.length < MIN_COMPARABLES) return null;
  const m = median(comparables)!;
  return monthly < m * LOW_RENT_SHARE ? { median: m } : null;
}
