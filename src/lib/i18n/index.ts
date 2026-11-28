// Languages (Part 32). Pure: the locale list, the messages and t(). Everything is translated on the server, so no
// dictionary is ever sent to the browser (pages stay inside their size budget). Missing keys fall back to English.
import { en, type MessageKey } from "./en.ts";
import { hi } from "./hi.ts";
import { kn } from "./kn.ts";
import { bn, gu, ml, mr, ta, te } from "./more.ts";

export type Locale = "en" | "hi" | "kn" | "ta" | "te" | "mr" | "bn" | "ml" | "gu";
export type { MessageKey };

// native: how the language names itself; html: the <html lang>; full: every renter-page key is translated.
export const LOCALES: Record<Locale, { native: string; english: string; html: string; full: boolean }> = {
  en: { native: "English", english: "English", html: "en-IN", full: true },
  hi: { native: "हिन्दी", english: "Hindi", html: "hi-IN", full: true },
  kn: { native: "ಕನ್ನಡ", english: "Kannada", html: "kn-IN", full: true },
  ta: { native: "தமிழ்", english: "Tamil", html: "ta-IN", full: false },
  te: { native: "తెలుగు", english: "Telugu", html: "te-IN", full: false },
  mr: { native: "मराठी", english: "Marathi", html: "mr-IN", full: false },
  bn: { native: "বাংলা", english: "Bengali", html: "bn-IN", full: false },
  ml: { native: "മലയാളം", english: "Malayalam", html: "ml-IN", full: false },
  gu: { native: "ગુજરાતી", english: "Gujarati", html: "gu-IN", full: false },
};

export const MESSAGES: Record<Locale, Partial<Record<MessageKey, string>>> = { en, hi, kn, ta, te, mr, bn, ml, gu };

export const isLocale = (v: unknown): v is Locale => typeof v === "string" && v in LOCALES;

export type T = (key: MessageKey, vars?: Record<string, string | number>) => string;

// A translator for one language: the message, or English when that language doesn't have it yet.
export function translator(locale: Locale): T {
  const own = MESSAGES[locale];
  return (key, vars) => {
    let s: string = own[key] ?? en[key] ?? key;
    if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
    return s;
  };
}

// The placeholders a message uses, for the tests: every language must use the same ones as English.
export const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

// Part 33: the translated messages a client component needs (by key prefix), so the server can hand them over as a
// prop and no dictionary is ever downloaded. Missing ones come back in English.
export function subset(locale: Locale, prefixes: string[]): Record<string, string> {
  const t = translator(locale);
  const out: Record<string, string> = {};
  for (const k of Object.keys(en) as MessageKey[]) if (prefixes.some((p) => k.startsWith(p))) out[k] = t(k);
  return out;
}
