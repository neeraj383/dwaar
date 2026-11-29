import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { renterVisits } from "@/lib/visits";
import { guestStays } from "@/lib/stays";
import { shortlist } from "@/lib/shortlist";
import { inbox } from "@/lib/chat";
import { recentlyViewed } from "@/lib/renterDashboard";
import { rupees } from "@/lib/money";
import { bhkLabel } from "@/lib/listing";
import { ListingCard } from "@/components/ListingCard";
import { VisitCard } from "@/components/VisitCard";
import { ArrowRight, Bell, Calendar, Chat, Heart, Search, User } from "@/components/Icons";
import { prefsSummary, prefsToSearch } from "@/lib/onboarding";
import { searchPrefsOf } from "@/lib/onboardingData";
import { allLocalities } from "@/lib/queries";
import { todayIN } from "@/lib/time";
import { picksFor } from "@/lib/picksData";
import { aboutOf } from "@/lib/aboutYouData";
import { answeredCount } from "@/lib/aboutYou";
import { savedSearchesOf } from "@/lib/savedSearches";

export const dynamic = "force-dynamic";
export const metadata = { title: "My renting" };

// The renter dashboard (Part 13): the next visits, the shortlist, chats waiting for a reply and homes seen lately.
export default async function RenterDashboard() {
  const user = await requireUser("/me");
  const now = new Date().toISOString();
  const visits = JSON.parse(JSON.stringify(renterVisits(user.id))) as ReturnType<typeof renterVisits>;
  const upcoming = visits
    .filter((v) => (v.status === "requested" || v.status === "confirmed") && v.slot_start >= now)
    .sort((a, b) => a.slot_start.localeCompare(b.slot_start));
  const saved = shortlist(user.id);
  const liveSaved = saved.filter((s) => s.status === "live");
  const chats = inbox(user.id).filter((c) => c.role === "renter");
  const unread = chats.reduce((n, c) => n + c.unread, 0);
  const recent = recentlyViewed(user.id);
  const savedIds = new Set(saved.map((s) => s.id));
  const cheapest = liveSaved.length ? Math.min(...liveSaved.map((s) => s.monthly)) : null;

  const tiles = [
    { label: "Visits coming up", value: upcoming.length, note: upcoming.filter((v) => v.status === "confirmed").length + " confirmed", href: "/visits" },
    { label: "Saved homes", value: liveSaved.length, note: cheapest !== null ? `from ${rupees(cheapest)}/month` : "tap the heart to save", href: "/shortlist" },
    { label: "Unread messages", value: unread, note: `${chats.length} chat${chats.length === 1 ? "" : "s"}`, href: "/inbox" },
    { label: "Seen lately", value: recent.length, note: "homes you opened", href: "#recent" },
  ];
  // Part 30: short stays show as a tile once the person has booked one.
  const trips = guestStays(user.id).filter((s) => s.status === "requested" || s.status === "confirmed");
  if (trips.length) tiles.splice(1, 0, { label: "Stays coming up", value: trips.length, note: trips.filter((s) => s.status === "confirmed").length + " confirmed", href: "/trips" });

  // Part 25: what they told us on /welcome, as a one-tap search (or an invitation to tell us).
  const { prefs } = searchPrefsOf(user.id);
  const area = prefs?.locality ? allLocalities().find((l) => l.slug === prefs.locality)?.name ?? null : null;

  const picks = picksFor(user.id, 4);
  const aboutCount = answeredCount(aboutOf(user.id).seeker);
  const searches = savedSearchesOf(user.id);
  return (
    <div className="wrap page stack">
      <div className="section-head" style={{ marginBottom: 0 }}>
        <div>
          <h1 style={{ fontSize: "1.6rem", marginBottom: 2 }}>Namaste, {user.name?.split(" ")[0] || "there"}</h1>
          <p className="muted" style={{ margin: 0 }}>Your home search, in one place</p>
        </div>
        <Link href="/account" className="btn btn-ghost btn-sm">Account</Link>
      </div>

      {/* New here (nothing saved, booked or opened yet): three first steps instead of a row of zeros. */}
      {tiles.every((t) => t.value === 0) ? (
        <ol className="card first-steps" aria-label="Get started">
          {[
            { icon: <Search size={20} />, title: "Find homes you like", note: "Search by area, budget and size, or by your commute.", href: "/rent" },
            { icon: <Heart size={20} />, title: "Save them with the heart", note: "Add notes and compare up to 3 side by side.", href: "/rent" },
            { icon: <Calendar size={20} />, title: "Book a visit", note: "Pick a time the owner opened. Your number stays hidden.", href: "/rent?verified=1" },
          ].map((s) => (
            <li key={s.title}>
              <Link href={s.href} className="link-row">
                <span className="icon-badge">{s.icon}</span>
                <span className="link-row-main"><b>{s.title}</b><span className="small muted">{s.note}</span></span>
                <ArrowRight size={18} className="link-row-go" />
              </Link>
            </li>
          ))}
        </ol>
      ) : (
        <ul className="dash-tiles" aria-label="Your search">
          {tiles.map((t) => (
            <li key={t.label}>
              <Link href={t.href} className="card dash-tile dash-tile-link">
                <span className="small muted">{t.label}</span>
                <b className="dash-num">{t.value}</b>
                <span className="small muted">{t.note}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <div className="card card-pad row for-you" style={{ justifyContent: "space-between", gap: 12 }}>
        <div style={{ minWidth: 0 }}>
          <h2 style={{ fontSize: "1.05rem", margin: 0 }}>{prefs ? "Homes for you" : "What are you looking for?"}</h2>
          <p className="small muted" style={{ margin: 0 }}>{prefs ? prefsSummary(prefs, area) : "Answer 3 quick questions and we'll show the homes that fit."}</p>
        </div>
        <div className="row" style={{ gap: 8 }}>
          {prefs ? <Link href="/welcome?next=%2Fme" className="btn btn-ghost btn-sm">Change</Link> : null}
          <Link href={prefs ? prefsToSearch(prefs, todayIN()) : "/welcome?next=%2Fme"} className="btn btn-primary btn-sm">{prefs ? "Show homes" : "Start"}</Link>
        </div>
      </div>

      {/* Part 31: picks from their answers and the areas they've been looking at; about-you and saved searches. */}
      {picks.length ? (
        <section className="stack" aria-labelledby="me-picks">
          <div className="row" style={{ justifyContent: "space-between" }}>
            <h2 id="me-picks" style={{ fontSize: "1.15rem", margin: 0 }}>Picks for you</h2>
            <Link href="/about-you?next=%2Fme" className="small">Improve your picks ›</Link>
          </div>
          <div className="listing-grid">
            {picks.map((p) => <ListingCard key={p.id} l={p} saved={false} why={p.reasons} morph={false} />)}
          </div>
        </section>
      ) : null}

      <div className="grid-2 me-links">
        <Link href="/about-you?next=%2Fme" className="card link-row">
          <span className="icon-badge"><User size={20} /></span>
          <span className="link-row-main"><b>About you</b><span className="small muted">{aboutCount ? `${aboutCount} answers · private to you` : "A few optional questions for better picks"}</span></span>
          <ArrowRight size={18} className="link-row-go" />
        </Link>
        <Link href="/searches" className="card link-row">
          <span className="icon-badge"><Bell size={20} /></span>
          <span className="link-row-main"><b>Saved searches</b><span className="small muted">{searches.length ? `${searches.length} saved · ${searches.filter((x) => x.alert).length} with alerts` : "Save a search to hear about new homes"}</span></span>
          <ArrowRight size={18} className="link-row-go" />
        </Link>
      </div>

      <section className="stack" aria-labelledby="me-visits">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <h2 id="me-visits" style={{ fontSize: "1.15rem", margin: 0 }}>Next visits</h2>
          {visits.length ? <Link href="/visits" className="small">All visits ›</Link> : null}
        </div>
        {upcoming.length ? (
          upcoming.slice(0, 2).map((v) => <VisitCard key={v.id} visit={v} showListing />)
        ) : (
          <div className="card card-pad row" style={{ flexWrap: "nowrap", alignItems: "flex-start" }}>
            <span className="icon-badge"><Calendar size={22} /></span>
            <p className="small muted" style={{ margin: 0 }}>
              No visits booked. Take a home&apos;s tour first, then tap <b>Book a visit</b>. You get the exact address once the owner confirms.
            </p>
          </div>
        )}
      </section>

      {chats.length ? (
        <section className="stack" aria-labelledby="me-chats">
          <div className="row" style={{ justifyContent: "space-between" }}>
            <h2 id="me-chats" style={{ fontSize: "1.15rem", margin: 0 }}>Chats with owners</h2>
            <Link href="/inbox" className="small">Inbox ›</Link>
          </div>
          <ul className="card home-list">
            {chats.slice(0, 3).map((c) => (
              <li key={c.id}>
                <Link href={`/inbox/${c.id}`} className="home-row">
                  <span className="icon-badge"><Chat size={20} /></span>
                  <span className="home-row-main">
                    <b>{c.listing_title || `${bhkLabel(c.bhk)} in ${c.locality_name ?? "…"}`}</b>
                    <span className="muted small" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {c.last_body ? `${c.last_mine ? "You: " : `${c.other_name}: `}${c.last_body}` : `Chat with ${c.other_name}`}
                    </span>
                  </span>
                  {c.unread ? <span className="badge" aria-label={`${c.unread} unread`}>{c.unread}</span> : <span aria-hidden="true" className="muted">›</span>}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="stack" aria-labelledby="me-saved">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <h2 id="me-saved" style={{ fontSize: "1.15rem", margin: 0 }}>Your shortlist</h2>
          {saved.length ? <Link href="/shortlist" className="small">Notes and compare ›</Link> : null}
        </div>
        {liveSaved.length ? (
          <div className="listing-grid">
            {liveSaved.slice(0, 3).map((l) => <ListingCard key={l.id} l={l} saved morph={false} />)}
          </div>
        ) : (
          <div className="card card-pad">
            <p className="small muted" style={{ margin: 0 }}>Save homes with the heart while you search. Pick 3 to compare them side by side.</p>
            <Link href="/rent" className="btn btn-primary" style={{ marginTop: 12 }}>Start searching</Link>
          </div>
        )}
      </section>

      {recent.length ? (
        <section className="stack" aria-labelledby="me-recent" id="recent">
          <h2 id="me-recent" style={{ fontSize: "1.15rem", margin: 0 }}>Seen lately</h2>
          <div className="listing-grid">
            {recent.map((l) => <ListingCard key={l.id} l={l} saved={savedIds.has(l.id)} morph={false} />)}
          </div>
        </section>
      ) : null}
    </div>
  );
}
