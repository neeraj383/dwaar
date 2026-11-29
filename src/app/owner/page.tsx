import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { LISTING_STATUS, bhkLabel } from "@/lib/listing";
import { rupees } from "@/lib/money";
import { ownerListings } from "@/lib/queries";
import { daysAgo } from "@/lib/time";
import { ArrowRight, Camera, Chat, ShieldCheck, User } from "@/components/Icons";
import { inbox } from "@/lib/chat";
import { ownerVisits } from "@/lib/visits";
import { hostStays } from "@/lib/stays";
import { aboutOf } from "@/lib/aboutYouData";
import { answeredCount } from "@/lib/aboutYou";
import { LogoMark } from "@/components/Logo";
import { InstallApp } from "@/components/InstallApp";
import { OwnerSetup } from "@/components/OwnerSetup";
import { HomeArt } from "@/components/HomeArt";
import { ScoreBadge } from "@/components/ListingScore";
import { coversFor } from "@/lib/tours";
import { insights } from "@/lib/insights";
import { listingScoreFor } from "@/lib/listingScoreData";

export const dynamic = "force-dynamic";

export const metadata = { title: "My homes" };

const STATUS_CHIP: Record<string, string> = {
  live: "chip-brand",
  pending_review: "chip-brand",
  draft: "",
  paused: "chip-warn",
  rented: "",
  expired: "chip-warn",
  rejected: "chip-danger",
};

// Owner dashboard (Part 13): this week's numbers across all homes, then each home with its listing score and the
// one thing that would help it most.
export default async function OwnerHome() {
  const user = await requireUser("/owner");
  if (user.role !== "owner") {
    return (
      <div className="wrap page">
        <div className="narrow card card-pad empty">
          <LogoMark size={56} />
          <h1 style={{ fontSize: "1.4rem", marginTop: 12 }}>Renting out a home?</h1>
          <p className="muted">Your account is set up for finding a home. Switch to owner to list one. You can switch back any time.</p>
          <Link href="/account" className="btn btn-primary">Switch to owner</Link>
        </div>
      </div>
    );
  }

  const listings = ownerListings(user.id);
  const now = new Date().toISOString();
  const leads = ownerVisits(user.id);
  const toReply = leads.filter((v) => v.status === "requested" && v.awaiting === "owner" && v.slot_start > now).length;
  const comingUp = leads.filter((v) => v.status === "confirmed" && v.slot_start > now).length;
  const chats = inbox(user.id, { role: "owner" });
  const unread = chats.reduce((n, c) => n + c.unread, 0);
  const covers = coversFor(listings.map((l) => l.id));
  const everLive = (s: string) => ["live", "paused", "rented", "expired"].includes(s);
  const homes = listings.map((l) => ({ l, score: listingScoreFor(l.id), stats: everLive(l.status) ? insights(l.id) : null }));
  const sum = (pick: (h: (typeof homes)[number]) => number) => homes.reduce((n, h) => n + pick(h), 0);
  const tiles = [
    { label: "Live homes", value: listings.filter((l) => l.status === "live").length, note: `of ${listings.length}` },
    { label: "Views this week", value: sum((h) => h.stats?.views.d7 ?? 0), note: `${sum((h) => h.stats?.tourOpens.d7 ?? 0)} tour opens` },
    { label: "New enquiries", value: sum((h) => (h.stats?.chats.d7 ?? 0) + (h.stats?.visitRequests.d7 ?? 0)), note: "last 7 days" },
    { label: "Visits coming up", value: comingUp, note: toReply ? `${toReply} to reply` : "all answered" },
  ];
  // Part 30: stay requests waiting for this host, and stays coming up.
  const myStays = hostStays(user.id);
  const stayAsks = myStays.filter((x) => x.status === "requested").length;
  const stayNext = myStays.filter((x) => x.status === "confirmed").length;
  const stayStrip = myStays.length ? (
    <Link href="/owner/stays" className="card card-pad leads-strip">
      <span className="icon-badge"><Chat size={22} /></span>
      <span>
        <b>Stay requests</b>
        <span className="small muted" style={{ display: "block" }}>
          {[stayAsks ? `${stayAsks} to answer` : "", stayNext ? `${stayNext} confirmed` : ""].filter(Boolean).join(" · ") || "No open requests"}
        </span>
      </span>
      {stayAsks ? <span className="badge">{stayAsks}</span> : null}
    </Link>
  ) : null;

  const listerAnswers = answeredCount(aboutOf(user.id).lister);
  return (
    <div className="wrap page stack">
      <div className="section-head" style={{ marginBottom: 0 }}>
        <div>
          <h1 style={{ fontSize: "1.6rem", marginBottom: 2 }}>Namaste, {user.name?.split(" ")[0] || "there"}</h1>
          <p className="muted" style={{ margin: 0 }}>Your listing dashboard</p>
        </div>
      </div>

      <OwnerSetup userId={user.id} />

      {listings.length ? (
        <ul className="dash-tiles" aria-label="This week">
          {tiles.map((t) => (
            <li key={t.label} className="card dash-tile">
              <span className="small muted">{t.label}</span>
              <b className="dash-num">{t.value}</b>
              <span className="small muted">{t.note}</span>
            </li>
          ))}
        </ul>
      ) : null}

      <InstallApp variant="card" />

      {chats.length || leads.length ? (
        <Link href="/owner/leads" className="card card-pad leads-strip">
          <span className="icon-badge"><Chat size={22} /></span>
          <span>
            <b>Leads</b>
            <span className="small muted" style={{ display: "block" }}>
              {[toReply ? `${toReply} to reply` : "", unread ? `${unread} unread` : "", comingUp ? `${comingUp} visits coming up` : ""].filter(Boolean).join(" · ") || `${chats.length} renters asked about your homes`}
            </span>
          </span>
          {toReply + unread ? <span className="badge">{toReply + unread}</span> : null}
        </Link>
      ) : null}

      {stayStrip}

      {/* Part 31: optional lister questions (private). */}
      <Link href="/about-you?as=lister&next=%2Fowner" className="card link-row about-strip">
        <span className="icon-badge"><User size={20} /></span>
        <span className="link-row-main"><b>About you as a lister</b><span className="small muted">{listerAnswers ? `${listerAnswers} answers · private to you` : "6 optional questions so we can help you let or sell faster"}</span></span>
        <ArrowRight size={18} className="link-row-go" />
      </Link>

      <div className="card card-pad row" style={{ justifyContent: "space-between", gap: 16 }}>
        <div className="row" style={{ flexWrap: "nowrap", alignItems: "flex-start" }}>
          <span className="icon-badge"><Camera size={22} /></span>
          <div>
            <h2 style={{ fontSize: "1.1rem", marginBottom: 2 }}>List a home in about 10 minutes</h2>
            <p className="muted small" style={{ margin: 0 }}>Fill in the details, then walk through each room with your phone. We build the tour for you.</p>
          </div>
        </div>
        <Link href="/owner/new" className="btn btn-primary">+ List a new home</Link>
      </div>

      {listings.length ? (
        <ul className="dash-homes">
          {homes.map(({ l, score, stats }) => {
            const cover = covers.get(l.id);
            const tip = score?.topTips[0];
            return (
              <li key={l.id} className="card dash-home">
                <Link href={`/owner/listings/${l.id}`} className="dash-home-link">
                  <span className="dash-thumb" aria-hidden="true">
                    {cover ? <img src={cover.sm ?? cover.lg} alt="" loading="lazy" /> : <HomeArt seed={l.id} bhk={l.bhk} type={l.property_type} />}
                  </span>
                  <span className="dash-home-main">
                    <b>{l.title || `${bhkLabel(l.bhk)} in ${l.locality_name ?? "…"} (draft)`}</b>
                    <span className="muted small">
                      {bhkLabel(l.bhk)} · {l.locality_name ?? "No locality yet"} · {l.rent ? `${rupees(l.rent)}/month` : "No rent yet"}
                    </span>
                    <span className="row" style={{ gap: 6 }}>
                      <span className={`chip ${STATUS_CHIP[l.status] ?? ""}`}>{LISTING_STATUS[l.status]}</span>
                      {l.verified_tour ? (
                        <span className="chip chip-verified"><ShieldCheck size={14} /> Tour {daysAgo(l.tour_captured_at)}</span>
                      ) : (
                        <span className="chip chip-warn">No verified tour</span>
                      )}
                      {l.needs_owner_check ? <span className="chip chip-brand">Added by our team · please check</span> : null}
                    </span>
                  </span>
                  {score ? <ScoreBadge score={score} /> : null}
                </Link>
                {stats ? (
                  <p className="dash-home-stats small">
                    <span><b>{stats.views.d7}</b> views</span>
                    <span><b>{stats.tourOpens.d7}</b> tour opens</span>
                    <span><b>{stats.saves}</b> saved</span>
                    <span><b>{stats.chats.d7 + stats.visitRequests.d7}</b> enquiries</span>
                    <span className="muted">this week</span>
                  </p>
                ) : null}
                {tip ? <p className="dash-tip small"><span className="score-gain">+{tip.gain}</span> {tip.text}</p> : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="card empty">
          <h3>No homes yet</h3>
          <p className="muted">Your first listing will show here, with views, tour opens and visit requests.</p>
        </div>
      )}
    </div>
  );
}
