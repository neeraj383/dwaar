import Link from "next/link";
import { ListingCard } from "@/components/ListingCard";
import { getCurrentUser } from "@/lib/auth";
import { SaveSearchButton } from "@/components/SaveSearchButton";
import { getT } from "@/lib/i18n/server";
import { LOCALES, isLocale, subset, translator as translatorFor } from "@/lib/i18n";
import { CITIES } from "@/lib/places";
import { allLocalities, popularAreas } from "@/lib/queries";
import { PAGE_SIZE, findPlace, searchListings } from "@/lib/search";
import { chips, parseFilters, toQuery, type Filters } from "@/lib/searchFilters";
import { savedIds } from "@/lib/shortlist";
import { ResultsMap } from "./ResultsMap";
import { SearchControls } from "./SearchControls";
import { Close } from "@/components/Icons";

export const dynamic = "force-dynamic";

type SP = Promise<Record<string, string | string[] | undefined>>;

function params(sp: Record<string, string | string[] | undefined>) {
  const u = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) if (typeof v === "string") u.set(k, v);
  return u;
}

export async function generateMetadata({ searchParams }: { searchParams: SP }) {
  const f = parseFilters(params(await searchParams));
  const place = findPlace(f);
  const where = place ? ` near ${place.label}` : f.q ? ` matching “${f.q}”` : " in Bengaluru";
  return { title: `Homes ${f.deal === "sale" ? "for sale" : f.deal === "stay" ? "for short stays" : "for rent"}${where}` };
}

// Renter search: place or landmark, filters, sort, list or map. Everything lives in the URL.
export default async function Rent({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const u = params(sp);
  const f = parseFilters(u);
  const view = u.get("view") === "map" ? "map" : "list";
  const { rows, total, place, pins, textOnly } = searchListings(f);
  const user = await getCurrentUser();
  const saved = savedIds(user?.id);
  const localities = allLocalities();
  const suggestions = [...new Set([...localities.map((l) => l.name), ...localities.flatMap((l) => l.landmarks.split(",").map((s) => s.trim()).filter(Boolean))])];
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  // Quick places under the heading: stays offer the cities and pilgrimage towns; rent and buy offer Bengaluru areas,
  // the busiest first (not the whole country in alphabetical order).
  const blr = localities.filter((l) => !CITIES.some((c) => c.slug === l.slug));
  const busiest = popularAreas(12).map((a) => a.slug);
  const quickPlaces = f.deal === "stay"
    ? CITIES.filter((c) => c.slug !== "bengaluru").slice(0, 12)
    : [...blr].sort((a, b) => (busiest.indexOf(a.slug) + 1 || 99) - (busiest.indexOf(b.slug) + 1 || 99)).slice(0, 12);
  const link = (g: Partial<Filters>) => `/rent${toQuery({ ...f, page: 1, ...g })}${view === "map" ? (toQuery({ ...f, page: 1, ...g }) ? "&" : "?") + "view=map" : ""}`;
  // Part 32: headings in the visitor's language (place names stay as they are).
  const { t, locale } = await getT();
  // Searching a city whose language we have (Chennai → Tamil…) offers it once on the page. Bengaluru areas don't.
  const city = CITIES.find((c) => c.slug === f.locality && c.slug !== "bengaluru");
  const suggest = city && isLocale(city.lang) && city.lang !== locale && city.lang !== "en" ? city.lang : null;
  const D = f.deal === "sale" ? "Sale" : f.deal === "stay" ? "Stay" : "Rent";
  const heading = place ? t(`rent.near${D}`, { place: place.label }) : f.q ? t(`rent.match${D}`, { q: f.q })
    : f.deal === "stay" ? (f.pilgrim ? t("rent.pilgrim") : t("rent.allStay")) : t(`rent.all${D}`);

  return (
    <div className="wrap page">
      {/* Part 29: rent or buy (stays join in Part 30); switching keeps the place, drops price filters that mean something else. */}
      <nav className="deal-tabs" aria-label={t("rent.tabsAria")}>
        {([["rent", t("rent.tabRent")], ["sale", t("rent.tabBuy")], ["stay", t("rent.tabStay")]] as const).map(([d, label]) => (
          <Link key={d} href={`/rent${toQuery({ q: f.q, locality: f.locality, radius: f.radius, bhk: f.bhk, deal: d })}`} aria-current={f.deal === d ? "page" : undefined}>{label}</Link>
        ))}
      </nav>
      <SearchControls filters={f} suggestions={suggestions} view={view} hasPlace={!!place} msgs={locale === "en" ? undefined : subset(locale, ["flt.", "sort.", "ess.", "face."])} />

      {suggest ? (
        <form action="/api/lang" method="post" className="lang-suggest" lang={LOCALES[suggest].html}>
          <input type="hidden" name="lang" value={suggest} />
          <button type="submit" className="btn btn-ghost btn-sm">{translatorFor(suggest)("lang.suggest", { lang: LOCALES[suggest].native })}</button>
        </form>
      ) : null}
      <div className="results-head">
        <h1 style={{ fontSize: "1.4rem", margin: 0 }}>{heading}</h1>
        <p className="muted small" style={{ margin: 0 }} aria-live="polite">
          {t(total === 1 ? "count.home" : "count.homes", { n: total })}
          {place ? ` · ${t("rent.within", { km: f.radius })}${place.localities.length > 1 ? ` (${place.localities.join(", ")})` : ""}` : ""}
          {textOnly ? " · searched titles and descriptions" : ""}
        </p>
        {/* Part 31: save these filters and hear about new homes that match. */}
        <SaveSearchButton query={toQuery({ ...f, page: 1 }).replace(/^\?/, "")} loggedIn={!!user} label={t("rent.save")} savedLabel={t("rent.saved")} />
      </div>

      {chips(f).length || f.q || f.locality ? (
        <div className="locality-chips" aria-label="Active filters">
          {(f.q || f.locality) ? <Link href={link({ q: "", locality: "", sort: f.sort === "distance" ? "recommended" : f.sort })} className="chip-x">{place?.label ?? f.q} <Close size={14} /></Link> : null}
          {chips(f).map((c) => <Link key={c.label} href={link(c.without)} className="chip-x">{c.label} <Close size={14} /></Link>)}
        </div>
      ) : (
        <div className="locality-chips" aria-label="Popular localities">
          {quickPlaces.map((l) => <Link key={l.slug} href={`/rent${toQuery({ locality: l.slug, deal: f.deal })}`}>{l.name}</Link>)}
        </div>
      )}

      <div className={`search-layout ${view === "map" ? "show-map" : ""}`}>
        <div className="search-list">
          {rows.length ? (
            <div className="listing-grid">
              {rows.map((l) => <ListingCard key={l.id} l={l} saved={user ? saved.has(l.id) : null} work={f.work || undefined} stayView={f.deal === "stay"} />)}
            </div>
          ) : (
            <div className="card empty">
              <h3>No homes match yet</h3>
              <p className="muted">Try a bigger budget, fewer filters{place ? ", or a wider distance" : ""}. New homes are added every day.</p>
              <div className="row" style={{ justifyContent: "center" }}>
                {place && f.radius < 10 ? <Link href={link({ radius: 10 })} className="btn btn-secondary">Search within 10 km</Link> : null}
                <Link href="/rent" className="btn btn-ghost">Clear everything</Link>
              </div>
            </div>
          )}
          {pages > 1 ? (
            <nav className="row pager" aria-label="Pages">
              {f.page > 1 ? <Link className="btn btn-ghost btn-sm" href={link({ page: f.page - 1 })}>← Previous</Link> : null}
              <span className="small muted">Page {f.page} of {pages}</span>
              {f.page < pages ? <Link className="btn btn-ghost btn-sm" href={link({ page: f.page + 1 })}>Next →</Link> : null}
            </nav>
          ) : null}
        </div>
        <aside className="search-map">
          <ResultsMap pins={pins} centre={place ? { lat: place.lat, lng: place.lng } : null} />
        </aside>
      </div>
    </div>
  );
}
