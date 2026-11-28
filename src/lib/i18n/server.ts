import "server-only";
import { cookies } from "next/headers";
import { getCurrentUser } from "../auth";
import { isLocale, translator, type Locale, type T } from "./index";

// The language for this request (Part 32): the `lang` cookie, else the language saved on the account, else English.
export const LANG_COOKIE = "lang";

export async function getLocale(): Promise<Locale> {
  try {
    const c = (await cookies()).get(LANG_COOKIE)?.value;
    if (isLocale(c)) return c;
  } catch {
    return "en"; // outside a request (static pages)
  }
  const user = await getCurrentUser().catch(() => null);
  return isLocale(user?.language) ? user.language : "en";
}

export async function getT(): Promise<{ t: T; locale: Locale }> {
  const locale = await getLocale();
  return { t: translator(locale), locale };
}
