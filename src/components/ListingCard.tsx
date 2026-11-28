import Link from "next/link";
import { hubBySlug } from "@/lib/commute";
import { PER, leadStayPrice } from "@/lib/stays/display";
import { FURNISHING, bhkLabel, type ListingRow } from "@/lib/listing";
import { moveInCost, monthlyTotal, rupees, rupeesShort } from "@/lib/money";
import { availableLabel, daysAgo } from "@/lib/time";
import { samplePhotosFor, samplePhotosOn } from "@/lib/samplePhotos";
import { HomeArt } from "./HomeArt";
import { ShieldCheck } from "./Icons";
import { SaveButton } from "./SaveButton";
import { CardPhotos, type CardPhoto } from "./CardPhotos";
import { getT } from "@/lib/i18n/server";

type Props = {
  l: ListingRow & { distance_km?: number | null };
  saved?: boolean | null; // undefined = no save button; null = not logged in
  eager?: boolean; // the first cards on a page load their photo at once
  morph?: boolean; // Part 27: the photo glides into the home page (off where a home can be listed twice on one page)
  stayView?: boolean; // Part 30: shown in stay results (rentals that also host stays show their stay price)
  work?: string; // Part 28: the renter's work hub slug, when search worked out each home's commute
  why?: string[]; // Part 31: why this home was picked for you
};

const SHORT_FURNISHING: Record<string, string> = { unfurnished: "Unfurnished", semi: "Semi-furnished", full: "Furnished" };

// The photos a card shows. On the live site: only the home's own tour cover. Off it (the demo and its sample homes,
// whose "tours" are test pictures), clearly labelled sample photos come first and the tour cover last.
export function cardPhotos(l: Pick<ListingRow, "id" | "bhk" | "property_type" | "cover" | "title">): { photos: CardPhoto[]; sample: boolean } {
  const tour: CardPhoto[] = l.cover ? [{ src: l.cover, alt: `${l.title}, from its tour` }] : [];
  if (!samplePhotosOn()) return { photos: tour, sample: false };
  return { photos: [...samplePhotosFor(l).map((p) => ({ src: p.sm, alt: p.alt })), ...tour], sample: true };
}

// One home in a list, Airbnb style (Part 21): photos first, then the place, the title, the facts and the price.
// Always shows the two numbers renters care about most: the monthly total (rent + maintenance) and the cash to
// move in (deposit + first month).
export async function ListingCard({ l, saved, eager, morph = true, work, stayView = false, why }: Props) {
  const { t } = await getT(); // Part 32: the card's fixed words in the visitor's language
  const hub = hubBySlug(work);
  // Part 30: a stays-only home (or any home in stay results) shows its stay price, and its place of worship if near one.
  const stay = l.deal === "stay" || stayView ? leadStayPrice(l) : null;
  const shrine = (l as { shrine?: { name: string; km: number } | null }).shrine ?? null;
  const trip = (l as { commute?: { minutes: number } | null }).commute ?? null;
  const monthly = monthlyTotal(l.rent, l.maintenance);
  const { photos, sample } = cardPhotos(l);
  const href = hub ? `/listing/${l.id}?work=${hub.slug}` : `/listing/${l.id}`;
  const badge = (
    <>
      {l.verified_tour ? (
        <span className="cp-badge cp-badge-verified"><ShieldCheck size={13} /> Verified · {daysAgo(l.tour_captured_at)}</span>
      ) : l.cover ? (
        <span className="cp-badge">Tour</span>
      ) : null}
      {sample ? <span className="cp-sample" title="Sample photos, not this home">{t("card.sample")}</span> : null}
    </>
  );
  const heart = saved !== undefined ? <SaveButton listingId={l.id} saved={saved} /> : null;
  return (
    <article className="lc">
      {photos.length ? (
        <CardPhotos href={href} title={l.title} photos={photos} badge={badge} eager={eager} morph={morph ? `home-${l.id}` : undefined}>{heart}</CardPhotos>
      ) : (
        <div className="cp">
          <Link href={href} className="cp-track" tabIndex={-1} aria-hidden="true"><HomeArt seed={l.id} bhk={l.bhk} type={l.property_type} /></Link>
          {badge}
          {heart}
        </div>
      )}
      <Link href={href} className="lc-body">
        <span className="lc-top">
          <span className="lc-place">
            {l.locality_name}{typeof l.distance_km === "number" && !trip ? ` · ${l.distance_km} km away` : ""}
            {trip && hub ? <span className="lc-commute"> · ~{trip.minutes} min to {hub.name.split(" (")[0]}</span> : null}
          </span>
          <span className="lc-when">{availableLabel(l.available_from)}</span>
        </span>
        <span className="lc-title">{l.title}</span>
        <span className="lc-meta">
          {bhkLabel(l.bhk)} · {SHORT_FURNISHING[l.furnishing] ?? FURNISHING[l.furnishing]}
          {l.area_sqft ? ` · ${l.area_sqft.toLocaleString("en-IN")} sq ft` : ""}
        </span>
        {why?.length ? <span className="lc-why">✓ {why.join(" · ")}</span> : null}
        {stay ? (
          <span className="lc-price">
            <span className="lc-unit">{t("card.from")}</span> <b>{rupees(stay.rate)}</b> <span className="lc-unit">{t(`per.${stay.unit}`)}</span>
            {shrine ? <><span className="lc-dot" aria-hidden="true">·</span><span className="lc-move">~{shrine.km} km to {shrine.name.split(" (")[0]}</span></> : null}
          </span>
        ) : l.deal === "sale" && l.sale_price ? (
          <span className="lc-price">
            <b>{rupeesShort(l.sale_price)}</b> <span className="lc-unit">{t("card.forSale")}</span>
            {l.area_sqft ? <><span className="lc-dot" aria-hidden="true">·</span><span className="lc-move">{rupees(Math.round(l.sale_price / l.area_sqft))}/sq ft</span></> : null}
          </span>
        ) : (
        <span className="lc-price" title={l.maintenance ? `Rent ${rupees(l.rent)} + maintenance ${rupees(l.maintenance)}` : "Maintenance included"}>
          <b>{rupees(monthly)}</b> <span className="lc-unit">{t("card.month")}</span>
          <span className="lc-dot" aria-hidden="true">·</span>
          <span className="lc-move">{t("card.toMoveIn", { amount: rupeesShort(moveInCost(l.rent, l.maintenance, l.deposit)) })}</span>
        </span>
        )}
      </Link>
    </article>
  );
}
