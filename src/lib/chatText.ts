// Chat text rules. Pure (no imports) so tests can run it directly.

export const MAX_MESSAGE = 1000;
export const HIDDEN_NUMBER = "[number hidden]";

// Indian mobile numbers, written with or without +91 / 0, spaces, dashes or dots between the digits
// ("98450 12345", "+91-98450-12345", "9 8 4 5 0 1 2 3 4 5"). Rent amounts like 25,000 are not touched.
const PHONE = /(?<!\d)(?:(?:\+|00)?91[\s.-]*|0[\s.-]*)?[6-9](?:[\s.-]*\d){9}(?!\d)/g;

// Hides phone numbers until a visit is confirmed. Returns the text and how many were hidden.
export function hidePhones(text: string): { text: string; hidden: number } {
  let hidden = 0;
  const out = text.replace(PHONE, () => {
    hidden++;
    return HIDDEN_NUMBER;
  });
  return { text: out, hidden };
}

// Tidies a typed message: trims, collapses runs of blank lines and spaces. Returns "" for an empty message.
export function cleanMessage(text: unknown): string {
  if (typeof text !== "string") return "";
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// Starter questions renters can tap (P1 "quick replies", the simple version).
export const QUICK_QUESTIONS = [
  "Is this home still available?",
  "Can I visit this weekend?",
  "Are bachelors allowed?",
  "Is the deposit negotiable?",
  "Is there a power backup?",
];
