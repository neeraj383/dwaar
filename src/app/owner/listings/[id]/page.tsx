import Link from "next/link";
import { Celebrate } from "@/components/Celebrate";
import { notFound } from "next/navigation";
import { AuthError, requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { FURNISHING, LISTING_STATUS, bhkLabel, type ListingStatus } from "@/lib/listing";
import { missingForSubmit } from "@/lib/listingInput";
import { ownerMovesFrom } from "@/lib/listingStatus";
import { getOwnListing, type OwnListing } from "@/lib/ownerListings";
import { monthlyTotal, rupees } from "@/lib/money";
import { availableLabel, dateIN, dateTimeIN, todayIN } from "@/lib/time";
import { Calendar, Camera, Lock } from "@/components/Icons";
import { insights } from "@/lib/insights";
import { ownerVisits } from "@/lib/visits";
import { InsightsCard } from "./InsightsCard";
import { ProgressSteps } from "@/components/ProgressSteps";
import { StillAvailable } from "./StillAvailable";
import { EXPIRE_AFTER_DAYS } from "@/lib/staleCheck";
import { OwnerActions } from "./OwnerActions";
import { ScoreCard } from "@/components/ListingScore";
import { listingScoreFor } from "@/lib/listingScoreData";

export const dynamic = "force-dynamic";
export const metadata = { title: "Your home" };

const STATUS_HELP: Record<ListingStatus, string> = {
  draft: "Only you can see this. Finish the steps and publish it: it goes live straight away.",
  pending_review: "Our team is checking your home. This usually takes less than a day.",
  live: "Renters can find and share your home.",
  paused: "Hidden from renters. Resume any time.",
  rented: "Congratulations! Hidden from renters. Relist when it's free again.",
  expired: "Hidden because we didn't hear back about availability. Relist to show it again.",
  rejected: "Hidden from renters: our team asked for a few changes. Make them and publish again.",
};

// What the tour card says for each tour state.
const TOUR_CARD: Record<string, { title: string; text: string; button: string; href: "tour" | "capture" }> = {
  none: { title: "Shoot your 360° tour", text: "Homes with a verified tour get more serious enquiries and fewer wasted visits. Takes about 10 minutes.", button: "Start shooting", href: "capture" },
  draft: { title: "Finish shooting your tour", text: "", button: "Continue shooting", href: "capture" },
  processing: { title: "Your tour is being built", text: "Thanks! We're putting your rooms together. You'll check it before renters see it.", button: "See progress", href: "tour" },
  ready: { title: "Your tour is ready to check", text: "Walk through it, put arrows on the doorways, then publish it.", button: "Review and publish", href: "tour" },
  published: { title: "Your tour is live", text: "Renters can walk through your home. You can still tidy up rooms and arrows.", button: "Open your tour", href: "tour" },
  failed: { title: "We couldn't build your tour", text: "Some photos couldn't be read. Please shoot the home again.", button: "Shoot again", href: "capture" },
};

const STATUS_CHIP: Record<ListingStatus, string> = {
  draft: "", pending_review: "chip-brand", live: "chip-brand", paused: "chip-warn",
  rented: "", expired: "chip-warn", rejected: "chip-danger",
};

// The owner's page for one home: status, what to do next, a summary and its history.
export default async function OwnerListingPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ submitted?: string }>;
}) {
  const { id } = await params;
  const { submitted } = await searchParams;
  const user = await requireUser(`/owner/listings/${id}`);
  let l: OwnListing;
  try {
    l = getOwnListing(Number(id), user.id);
  } catch (err) {
    if (err instanceof AuthError) notFound();
    throw err;
  }
  const missing = missingForSubmit(l);
  const history = db()
    .prepare("SELECT from_status, to_status, note, at FROM listing_status_history WHERE listing_id = ? ORDER BY id DESC LIMIT 20")
    .all(l.id) as { from_status: string | null; to_status: ListingStatus; note: string | null; at: string }[];
  // Publishing happens from the form's last step (it checks nothing is missing first).
  const moves = ownerMovesFrom(l.status).filter((m) => m.to !== "pending_review" && !(m.to === "live" && (l.status === "draft" || l.status === "rejected")));
  // The newest tour and how many of its rooms have files (shown on the tour card).
  const tour = db()
    .prepare(
      `SELECT t.status,
         (SELECT COUNT(*) FROM scenes s WHERE s.tour_id = t.id AND s.hidden = 0) AS rooms,
         (SELECT COUNT(DISTINCT m.scene_id) FROM media m JOIN scenes s ON s.id = m.scene_id
            WHERE s.tour_id = t.id AND s.hidden = 0 AND m.status = 'ready') AS done
       FROM tours t WHERE t.listing_id = ? ORDER BY t.version DESC LIMIT 1`,
    )
    .get(l.id) as { status: string; rooms: number; done: number } | undefined;
  const canEdit = l.status !== "rented" && l.status !== "expired";
  const trust = db().prepare("SELECT under_review, availability_asked_at, last_confirmed_at FROM listings WHERE id = ?").get(l.id) as { under_review: number; availability_asked_at: string | null; last_confirmed_at: string | null };
  const expiresOn = trust.availability_asked_at ? dateIN(new Date(Date.parse(trust.availability_asked_at) + EXPIRE_AFTER_DAYS * 86_400_000).toISOString()) : null;
  const everLive = !!l.published_at;
  const stats = everLive ? insights(l.id) : null;
  const score = listingScoreFor(l.id);
  const hasTimes = !!db().prepare("SELECT 1 FROM availability WHERE listing_id = ? AND kind IN ('weekly','extra') LIMIT 1").get(l.id);
  const now = new Date().toISOString();
  const homeVisits = everLive ? ownerVisits(user.id).filter((v) => v.listing_id === l.id) : [];
  const toReply = homeVisits.filter((v) => v.status === "requested" && v.awaiting === "owner" && v.slot_start > now).length;
  const comingUp = homeVisits.filter((v) => v.status === "confirmed" && v.slot_start > now).length;
  const title = l.title || `${bhkLabel(l.bhk ?? 1)} in ${l.locality_name ?? "…"} (draft)`;

  return (
    <div className="wrap page">
      <div className="form-shell stack" style={{ paddingBottom: 0 }}>
        <Link href="/owner" className="small">← My homes</Link>

        {submitted ? (
          <div className="banner banner-ok" role="status">Your home is live! Renters can find it now. Our team looks over new homes and may suggest changes.</div>
        ) : null}

        <div>
          <span className={`chip ${STATUS_CHIP[l.status]}`}>{LISTING_STATUS[l.status]}</span>
          <h1 style={{ fontSize: "1.5rem", marginTop: 10 }}>{title}</h1>
          <p className="muted" style={{ margin: 0 }}>{STATUS_HELP[l.status]}</p>
        </div>

        <ProgressSteps
          steps={[
            { label: "Details", done: missing.length === 0 || l.status !== "draft" },
            { label: "Tour", done: tour?.status === "published", note: tour?.status === "draft" ? `${tour.done}/${tour.rooms} rooms` : tour?.status === "processing" ? "building" : tour?.status === "ready" ? "check it" : undefined },
            { label: "Published", done: ["live", "paused", "rented", "expired"].includes(l.status), note: l.status === "pending_review" ? "with our team" : l.status === "rejected" ? "changes asked" : undefined },
            { label: "Live", done: l.status === "live" },
          ]}
        />
        {l.status === "live" && l.published_at && Date.now() - Date.parse(l.published_at) < 3 * 86_400_000 ? (
          <div className="banner banner-ok celebrate" role="status" data-celebrate>
            <Celebrate once={`live-${l.id}-${l.published_at}`} />
            <div><b>Your home is live.</b> Renters can find it, take the tour and book visits. Share it on WhatsApp to get your first visits faster.</div>
          </div>
        ) : null}

        {trust.under_review ? (
          <div className="banner banner-warn" role="status"><div><b>Hidden from renters for now.</b> A few renters reported this home and our team is checking it. We&apos;ll let you know soon; you don&apos;t need to do anything yet.</div></div>
        ) : null}
        {l.status === "live" && !trust.under_review && (trust.availability_asked_at || !trust.last_confirmed_at || Date.now() - Date.parse(trust.last_confirmed_at) > 3 * 86_400_000) ? (
          <StillAvailable listingId={l.id} asked={!!trust.availability_asked_at} expiresOn={expiresOn} />
        ) : null}

        {l.status === "rejected" && l.review_note ? (
          <div className="banner banner-warn"><div><b>What to change:</b> {l.review_note}</div></div>
        ) : null}
        {l.needs_owner_check ? (
          <div className="banner banner-info">Our team added this home from details you shared with us. Please check each step and submit it.</div>
        ) : null}

        <div className="card card-pad stack">
          {l.status === "draft" || l.status === "rejected" ? (
            <>
              {missing.length ? (
                <p style={{ margin: 0 }}><b>Still needed:</b> <span className="muted">{missing.join(", ")}</span></p>
              ) : (
                <p style={{ margin: 0 }}>Everything's filled in and ready to submit.</p>
              )}
              <Link href={`/owner/listings/${l.id}/edit`} className="btn btn-primary btn-block">
                {missing.length ? "Continue filling in" : l.status === "rejected" ? "Review and resubmit" : "Review and submit"}
              </Link>
            </>
          ) : (
            <>
              <OwnerActions id={l.id} moves={moves} today={todayIN()} />
              <div className="row">
                {canEdit ? <Link href={`/owner/listings/${l.id}/edit`} className="btn btn-ghost btn-sm">Edit details</Link> : null}
                {l.status === "live" ? <Link href={`/listing/${l.id}`} className="btn btn-ghost btn-sm">See what renters see</Link> : null}
              </div>
            </>
          )}
        </div>

        {l.status === "live" || l.status === "paused" ? (
          <div className="card card-pad stack">
            <div className="row" style={{ flexWrap: "nowrap", alignItems: "flex-start" }}>
              <span className="icon-badge"><Calendar size={22} /></span>
              <div>
                <h2 style={{ fontSize: "1.05rem", marginBottom: 2 }}>Visits and enquiries</h2>
                <p className="muted small" style={{ margin: 0 }}>
                  {!hasTimes
                    ? "Set your visit times so renters can book a slot instead of asking."
                    : toReply
                      ? `${toReply} visit ${toReply === 1 ? "request needs" : "requests need"} your reply.`
                      : comingUp
                        ? `${comingUp} ${comingUp === 1 ? "visit" : "visits"} coming up.`
                        : "No visits waiting. Renters book from your visit times."}
                </p>
              </div>
            </div>
            <div className="row">
              <Link href={`/owner/listings/${l.id}/visit-times`} className={`btn ${hasTimes ? "btn-ghost" : "btn-primary"}`}>{hasTimes ? "Visit times" : "Set visit times"}</Link>
              <Link href="/owner/leads" className={`btn ${toReply ? "btn-primary" : "btn-ghost"}`}>Leads{toReply ? ` (${toReply})` : ""}</Link>
            </div>
          </div>
        ) : null}

        {score ? <ScoreCard score={score} listingId={l.id} /> : null}

        {stats ? <InsightsCard stats={stats} /> : null}

        {canEdit ? (
          <div className="card card-pad stack">
            <div className="row" style={{ flexWrap: "nowrap", alignItems: "flex-start" }}>
              <span className="icon-badge"><Camera size={22} /></span>
              <div>
                <h2 style={{ fontSize: "1.05rem", marginBottom: 2 }}>{TOUR_CARD[tour?.status ?? "none"].title}</h2>
                <p className="muted small" style={{ margin: 0 }}>
                  {tour?.status === "draft" ? `${tour.done} of ${tour.rooms} rooms shot so far.` : TOUR_CARD[tour?.status ?? "none"].text}
                </p>
              </div>
            </div>
            <div className="row">
              {TOUR_CARD[tour?.status ?? "none"].href === "tour" || tour?.status === "processing" ? (
                <Link href={`/owner/listings/${l.id}/tour`} className="btn btn-primary">{TOUR_CARD[tour?.status ?? "none"].button}</Link>
              ) : (
                <Link href={`/owner/listings/${l.id}/capture`} className="btn btn-primary">{TOUR_CARD[tour?.status ?? "none"].button}</Link>
              )}
              {tour && tour.status !== "draft" ? (
                <Link href={`/owner/listings/${l.id}/floor-plan`} className="btn btn-ghost">Floor plan</Link>
              ) : null}
              {!tour || tour.status === "draft" || tour.status === "failed" ? (
                <Link href="/how-to-shoot" className="btn btn-ghost">How to shoot</Link>
              ) : null}
            </div>
          </div>
        ) : null}

        <div className="card card-pad">
          <h2 style={{ fontSize: "1.1rem" }}>Summary</h2>
          <ul className="summary-list">
            <li><span>Home</span><span>{bhkLabel(l.bhk ?? 1)} · {FURNISHING[(l.furnishing ?? "unfurnished") as keyof typeof FURNISHING]}</span></li>
            <li><span>Locality</span><span>{l.locality_name ?? "Not set"}</span></li>
            <li><span>Rent + maintenance</span><span>{l.rent ? rupees(monthlyTotal(l.rent, l.maintenance ?? 0)) : "Not set"}</span></li>
            <li><span>Deposit</span><span>{l.deposit ? rupees(l.deposit) : "Not set"}</span></li>
            <li><span>Move in</span><span>{l.available_from ? availableLabel(l.available_from) : "Not set"}</span></li>
            <li>
              <span className="row" style={{ gap: 6 }}><Lock size={16} /> Exact address</span>
              <span>{l.address_line || (l.lat ? "Pin set" : "Not set")}</span>
            </li>
          </ul>
        </div>

        <div className="card card-pad">
          <h2 style={{ fontSize: "1.1rem" }}>History</h2>
          <ol className="timeline">
            {history.map((h, i) => (
              <li key={i}>
                <b>{LISTING_STATUS[h.to_status] ?? h.to_status}</b> <span className="muted">· {dateTimeIN(h.at)}</span>
                {h.note ? <div className="muted small">{h.note}</div> : null}
              </li>
            ))}
          </ol>
        </div>
      </div>
    </div>
  );
}
