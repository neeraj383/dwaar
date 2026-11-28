// Indian mobile numbers: 10 digits starting with 6, 7, 8 or 9.

// Accepts "98450 12345", "+91 98450-12345", "098450 12345". Returns the 10 digits or null.
export function normalizeMobile(input: unknown): string | null {
  if (typeof input !== "string") return null;
  let digits = input.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  return /^[6-9]\d{9}$/.test(digits) ? digits : null;
}

// Stored form: +91XXXXXXXXXX
export function toE164(tenDigits: string): string {
  return "+91" + tenDigits;
}

// "+919845012345" -> "+91 98450 12345"
export function prettyPhone(e164: string): string {
  const d = e164.replace(/^\+91/, "");
  return `+91 ${d.slice(0, 5)} ${d.slice(5)}`;
}

// "+919845012345" -> "+91 98•••••345" (for places where the number must stay hidden)
export function maskPhone(e164: string): string {
  const d = e164.replace(/^\+91/, "");
  return `+91 ${d.slice(0, 2)}•••••${d.slice(7)}`;
}
