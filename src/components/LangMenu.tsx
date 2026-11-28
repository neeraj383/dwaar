import { LOCALES, type Locale } from "@/lib/i18n";

// Short marks for the header button (Part 33): the language's own script, so people spot theirs at a glance.
const SHORT: Record<Locale, string> = { en: "EN", hi: "हि", kn: "ಕ", ta: "த", te: "తె", mr: "म", bn: "বা", ml: "മ", gu: "ગુ" };

// The language button in the header (Part 33): one tap opens the list, one tap on a language switches the page.
// Plain HTML (<details> and a form of buttons), so it needs no JavaScript and costs nothing in the size budget.
export function LangMenu({ locale, label }: { locale: Locale; label: string }) {
  return (
    <details className="lang-menu">
      <summary aria-label={`${label}: ${LOCALES[locale].native}`} lang={LOCALES[locale].html}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" /></svg>
        <span>{SHORT[locale]}</span>
      </summary>
      <form action="/api/lang" method="post" className="lang-list">
        {(Object.keys(LOCALES) as Locale[]).map((l) => (
          <button key={l} type="submit" name="lang" value={l} lang={LOCALES[l].html} aria-current={l === locale ? "true" : undefined}>
            <b>{LOCALES[l].native}</b>{l === "en" ? null : <small>{LOCALES[l].english} · beta</small>}
          </button>
        ))}
      </form>
    </details>
  );
}
