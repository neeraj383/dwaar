import Link from "next/link";
import { ListingCard } from "@/components/ListingCard";
import { ScamBanner } from "@/components/ScamBanner";
import { FirstVisitTour } from "@/components/FirstVisitTour";
import { Bed, Chat, Cube, Family, Home as HomeIcon, Lock, Paw, Play, Rupee, Search, ShieldCheck, Sofa } from "@/components/Icons";
import { allLocalities, homeStats, liveListings, popularAreas } from "@/lib/queries";
import { CITIES, nearestShrine } from "@/lib/places";
import { getCurrentUser } from "@/lib/auth";
import { savedIds } from "@/lib/shortlist";
import { rupeesShort } from "@/lib/money";
import { getT } from "@/lib/i18n/server";
import type { MessageKey } from "@/lib/i18n";

export const dynamic = "force-dynamic";

const TRUST: { icon: React.ReactNode; title: MessageKey; text: MessageKey }[] = [
  { icon: <ShieldCheck size={22} />, title: "trust.1t", text: "trust.1d" },
  { icon: <Lock size={22} />, title: "trust.2t", text: "trust.2d" },
  { icon: <Chat size={22} />, title: "trust.3t", text: "trust.3d" },
];

// Quick ways into search, like Airbnb's category row. Each is an ordinary /rent filter link.
// label: a message key, or plain text for BHK sizes (the same in every language).
const CATEGORIES: { label: MessageKey | string; href: string; icon: React.ReactNode }[] = [
  { label: "cat.verified", href: "/rent?verified=1", icon: <ShieldCheck size={22} /> },
  { label: "cat.threeD", href: "/3d", icon: <Cube size={22} /> }, // Part 33: the 3D showcase
  { label: "cat.tour", href: "/rent?tour=1", icon: <Play size={22} /> },
  { label: "1 BHK", href: "/rent?bhk=1", icon: <Bed size={22} /> },
  { label: "2 BHK", href: "/rent?bhk=2", icon: <Bed size={22} /> },
  { label: "3 BHK+", href: "/rent?bhk=3,4", icon: <Bed size={22} /> },
  { label: "cat.furnished", href: "/rent?furnishing=full", icon: <Sofa size={22} /> },
  { label: "cat.pets", href: "/rent?pets=1", icon: <Paw size={22} /> },
  { label: "cat.under25", href: "/rent?max=25000", icon: <Rupee size={22} /> },
  { label: "cat.families", href: "/rent?tenant=family", icon: <Family size={22} /> },
];

// Renter home (Part 34, like MakeMyTrip and Airbnb): a teal band with the search card, categories, rows of homes,
// why to trust them, areas, how it works, owners.
export default async function Home() {
  const user = await getCurrentUser();
  const saved = savedIds(user?.id);
  const localities = allLocalities();
  const listings = liveListings({ limit: 8 });
  const forSale = liveListings({ limit: 4, deal: "sale" }); // Part 29
  // Part 30: short stays, and the ones near a place of worship (from the public point, about).
  const allStays = liveListings({ limit: 60, deal: "stay" });
  const stays = allStays.slice(0, 4);
  const pilgrimStays = allStays
    .map((l) => { const n = l.blur_lat !== null && l.blur_lng !== null ? nearestShrine(l.blur_lat, l.blur_lng) : null; return n ? { ...l, shrine: { name: n.shrine.name, km: n.km } } : null; })
    .filter((l): l is NonNullable<typeof l> => l !== null).slice(0, 4);
  const pilgrimTowns = CITIES.filter((c) => c.pilgrim);
  const stats = homeStats();
  const areas = popularAreas(8);
  const { t } = await getT(); // Part 32
  const tl = (label: string) => (label.includes(".") ? t(label as MessageKey) : label);

  return (
    <>
    {/* Part 25: a 4-tip tour for someone new (not logged in), once per device. */}
    {!user ? <FirstVisitTour /> : null}
    {/* Part 34 (like MakeMyTrip): the teal band carries on under the header with the headline and a white search card. */}
    <section className="home-hero">
      <div className="wrap">
        <h1>{t("home.h1a")} <em>{t("home.h1b")}</em></h1>
        <p className="hero3-lead">{t("home.lead")}</p>
        <div className="hero-card">
          <nav className="hero-tabs" aria-label={t("cat.aria")}>
            <Link href="/" aria-current="page"><HomeIcon size={18} /> {t("rent.tabRent")}</Link>
            <Link href="/rent?deal=sale"><Rupee size={18} /> {t("rent.tabBuy")}</Link>
            <Link href="/rent?deal=stay"><Bed size={18} /> {t("rent.tabStay")}</Link>
            <Link href="/3d"><Cube size={18} /> {t("cat.threeD")}</Link>
          </nav>
          <form action="/rent" className="hero3-search" role="search">
            <div className="hero3-field">
              <label htmlFor="loc">{t("hdr.where")}</label>
              <select id="loc" name="locality" defaultValue="">
                <option value="">{t("hdr.allCity")}</option>
                {localities.map((l) => (
                  <option key={l.slug} value={l.slug}>{l.name}</option>
                ))}
              </select>
            </div>
            <div className="hero3-field">
              <label htmlFor="max">{t("hdr.budget")}</label>
              <select id="max" name="max" defaultValue="">
                <option value="">{t("home.anyBudget")}</option>
                {[15000, 25000, 35000, 50000, 75000].map((m) => <option key={m} value={m}>{t("home.upTo", { amount: rupeesShort(m) })}</option>)}
              </select>
            </div>
            <div className="hero3-field">
              <label htmlFor="bhk">{t("hdr.size")}</label>
              <select id="bhk" name="bhk" defaultValue="">
                <option value="">{t("home.anySize")}</option>
                <option value="1">1 BHK</option>
                <option value="2">2 BHK</option>
                <option value="3">3 BHK</option>
                <option value="4">4+ BHK</option>
              </select>
            </div>
            <button className="hero3-go" type="submit"><Search size={18} /> <span>{t("home.search")}</span></button>
          </form>
        </div>
        <p className="hero3-stats">
          {t(stats.homes === 1 ? "count.home" : "count.homes", { n: stats.homes })} · {t(stats.verified === 1 ? "count.verifiedOne" : "count.verified", { n: stats.verified })} · {t("count.areas", { n: stats.areas })}
        </p>
      </div>
    </section>
    <div className="wrap">
      <nav className="cats" aria-label={t("cat.aria")}>
        {CATEGORIES.map((c) => (
          <Link key={c.label} href={c.href} className="cat">
            {c.icon}
            <span>{tl(c.label)}</span>
          </Link>
        ))}
      </nav>

      <section className="section section-tight">
        <div className="section-head">
          <h2>{t("sec.rent")}</h2>
          <Link href="/rent">{t("sec.showAll")}</Link>
        </div>
        <div className="listing-grid listing-row">
          {listings.map((l, i) => (
            <ListingCard key={l.id} l={l} saved={user ? saved.has(l.id) : null} eager={i < 4} />
          ))}
        </div>
      </section>

      {forSale.length ? (
        <section className="section section-tight">
          <div className="section-head">
            <h2>{t("sec.sale")}</h2>
            <Link href="/rent?deal=sale">{t("sec.showAll")}</Link>
          </div>
          <div className="listing-grid listing-row">
            {forSale.map((l) => <ListingCard key={l.id} l={l} saved={user ? saved.has(l.id) : null} />)}
          </div>
        </section>
      ) : null}

      {stays.length ? (
        <section className="section section-tight">
          <div className="section-head">
            <h2>{t("sec.stays")}</h2>
            <Link href="/rent?deal=stay">{t("sec.showAll")}</Link>
          </div>
          <p className="muted" style={{ marginTop: -6 }}>{t("sec.staysLead")}</p>
          <div className="listing-grid listing-row">
            {stays.map((l) => <ListingCard key={l.id} l={l} saved={user ? saved.has(l.id) : null} stayView />)}
          </div>
        </section>
      ) : null}

      <section className="section section-tight" aria-labelledby="pilgrim-h">
        <div className="section-head">
          <h2 id="pilgrim-h">{t("sec.pilgrim")}</h2>
          <Link href="/rent?deal=stay&amp;pilgrim=1">{t("sec.showAll")}</Link>
        </div>
        <p className="muted" style={{ marginTop: -6 }}>{t("sec.pilgrimLead")}</p>
        <div className="town-chips">
          {pilgrimTowns.map((c) => <Link key={c.slug} className="chip" href={`/rent?deal=stay&locality=${c.slug}`}>{c.name}</Link>)}
        </div>
        {pilgrimStays.length ? (
          <div className="listing-grid listing-row" style={{ marginTop: 16 }}>
            {pilgrimStays.map((l) => <ListingCard key={l.id} l={l} saved={user ? saved.has(l.id) : null} stayView />)}
          </div>
        ) : null}
      </section>

      <section className="trust-strip" aria-label={t("trust.aria")}>
        {TRUST.map((x) => (
          <div key={x.title} className="trust-item">
            <span className="trust-icon">{x.icon}</span>
            <div>
              <b>{t(x.title)}</b>
              <p>{t(x.text)}</p>
            </div>
          </div>
        ))}
      </section>

      {areas.length ? (
        <section className="section">
          <div className="section-head">
            <h2>{t("sec.areas")}</h2>
            <Link href="/rent?view=map">{t("sec.map")}</Link>
          </div>
          <div className="area-grid">
            {areas.map((a) => (
              <Link key={a.slug} href={`/rent?locality=${a.slug}`} className="area-tile">
                <b>{a.name}</b>
                <span>{t(a.homes === 1 ? "count.home" : "count.homes", { n: a.homes })} · {t("area.from", { amount: rupeesShort(a.from) })}</span>
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      <section className="section">
        <h2>{t("how.title")}</h2>
        <ol className="how">
          <li>
            <span className="how-num">1</span>
            <h3>{t("how.1t")}</h3>
            <p>{t("how.1d")}</p>
          </li>
          <li>
            <span className="how-num">2</span>
            <h3>{t("how.2t")}</h3>
            <p>{t("how.2d")}</p>
          </li>
          <li>
            <span className="how-num">3</span>
            <h3>{t("how.3t")}</h3>
            <p>{t("how.3d")}</p>
          </li>
        </ol>
      </section>

      <section className="section">
        <ScamBanner />
      </section>

      <section className="section owner-band">
        <div>
          <span className="eyebrow">{t("owner.eyebrow")}</span>
          <h2>{t("owner.h2")}</h2>
          <p>{t("owner.p")}</p>
        </div>
        <div className="row">
          <Link href="/owner/login" className="btn btn-primary btn-lg">{t("owner.cta")}</Link>
          <Link href="/how-to-shoot" className="btn btn-secondary btn-lg">{t("owner.how")}</Link>
        </div>
      </section>
    </div>
    </>
  );
}
