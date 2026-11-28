import { LOCALES, type Locale, type T } from "@/lib/i18n";

// The language switch (Part 32): a plain form, so it needs no JavaScript and works on any phone. /api/lang sets the
// cookie (and the account's language when logged in) and goes back to the same page. Non-English languages are beta.
export function LangSwitch({ locale, t, id = "lang" }: { locale: Locale; t: T; id?: string }) {
  return (
    <form action="/api/lang" method="post" className="lang-switch">
      <label htmlFor={id}>{t("lang.label")}</label>
      <select id={id} name="lang" className="select" defaultValue={locale}>
        {(Object.keys(LOCALES) as Locale[]).map((l) => (
          <option key={l} value={l} lang={LOCALES[l].html}>
            {LOCALES[l].native}{l === "en" ? "" : ` · ${LOCALES[l].english} (beta)`}
          </option>
        ))}
      </select>
      <button type="submit" className="btn btn-ghost btn-sm">{t("lang.change")}</button>
    </form>
  );
}
