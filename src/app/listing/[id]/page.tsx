import Link from "next/link";
import { LivingHere } from "./LivingHere";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { HomeArt } from "@/components/HomeArt";
import { Area, Bed, Calendar, Lock, Pin, ShieldCheck, Sofa, Spin360, Star } from "@/components/Icons";
import { PhotoMosaic, type MosaicPhoto } from "@/components/PhotoMosaic";
import { samplePhotosFor, samplePhotosOn, withSampleRooms } from "@/lib/samplePhotos";
import { ScamBanner } from "@/components/ScamBanner";
import { AMENITIES, FURNISHING, PROPERTY_TYPES, TENANT_PREFS, bhkLabel, floorLabel, parseJsonList } from "@/lib/listing";
import { depositMonths, moveInCost, monthlyTotal, rupees, rupeesShort } from "@/lib/money";
import { publicListing } from "@/lib/queries";
import { agoText, availableLabel, availableText, dateText, daysAgo } from "@/lib/time";
import { LOCALES, type MessageKey, type T } from "@/lib/i18n";
import { db } from "@/lib/db";
import type { FloorPlan } from "@/lib/floorPlan";
import { publishedTour } from "@/lib/tours";
import { ListingTour } from "./ListingTour";
import { getCurrentUser } from "@/lib/auth";
import { savedIds } from "@/lib/shortlist";
import { SaveButton } from "@/components/SaveButton";
import { ReportButton } from "@/components/ReportButton";
import { HOME_REASONS } from "@/lib/reports";
import { TrackView } from "@/components/TrackView";
import { ContactOwner } from "./ContactOwner";
import { MobileBookBar } from "./MobileBookBar";
import { conversationFor } from "@/lib/chat";
import { addressForRenter, visitForPair } from "@/lib/visits";
import { listingScoreFor } from "@/lib/listingScoreData";
import { StayBox } from "./StayBox";
import { getT } from "@/lib/i18n/server";
import { AmenityList, PrefList } from "@/components/Amenities";
import { subset } from "@/lib/i18n";
import { STAY_TAGS } from "@/lib/listing";
import { PER, leadStayPrice, offeredUnits } from "@/lib/stays/display";
import { todayIN } from "@/lib/time";

export const dynamic = "force-dynamic";

// "Verified tour · captured in-app 3 days ago (21 Nov 2026)", or a plain note when the tour isn't verified.
function TourBadge({ verified, capturedAt, rooms, t, html }: { verified: boolean; capturedAt: string | null; rooms: number; t: T; html: string }) {
  return verified ? (
    <div className="row" style={{ justifyContent: "space-between" }}>
      <span className="chip chip-verified" style={{ fontSize: "0.88rem", padding: "6px 12px" }}>
        <ShieldCheck size={16} /> {t("ld.tourVerified", { when: agoText(t, capturedAt) })}
      </span>
      <span className="small muted">{t("ld.tourShot", { date: dateText(html, capturedAt), n: rooms })}</span>
    </div>
  ) : (
    <div className="row" style={{ justifyContent: "space-between" }}>
      <span className="chip">{t("ld.tourOwner")}</span>
      <span className="small muted">{t("ld.rooms", { n: rooms })}</span>
    </div>
  );
}

type Props = { params: Promise<{ id: string }>; searchParams?: Promise<{ work?: string }> };

function load(id: string, includeHidden = false) {
  const n = Number(id);
  return Number.isInteger(n) && n > 0 ? publicListing(n, { includeHidden }) : null;
}

// The WhatsApp / social preview for a shared listing link: title, price, badge and the tour's cover photo.
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const l = load((await params).id);
  if (!l) return { title: "Home not found" };
  const tour = publishedTour(l.id);
  const lead = l.deal === "stay" ? leadStayPrice(l) : null;
  const title = l.deal === "sale" && l.sale_price
    ? `${bhkLabel(l.bhk)} for sale in ${l.locality_name} · ${rupeesShort(l.sale_price)}`
    : lead ? `Stay in ${l.locality_name} · ${rupees(lead.rate)} ${PER[lead.unit]}`
    : `${bhkLabel(l.bhk)} in ${l.locality_name} · ${rupees(l.rent)}/month`;
  const tourLine = l.verified_tour ? `Verified tour, shot ${daysAgo(l.tour_captured_at)}. ` : tour ? "Walk-through tour. " : "";
  const description = `${tourLine}${FURNISHING[l.furnishing]}, ${availableLabel(l.available_from).toLowerCase()}. ${l.description}`.slice(0, 280);
  const base = process.env.PUBLIC_URL || "http://localhost:3000";
  const images = tour?.cover ? [{ url: base + tour.cover.lg, width: 1200, alt: `${bhkLabel(l.bhk)} in ${l.locality_name}` }] : undefined;
  return {
    title, description,
    openGraph: { title, description, type: "website", url: `${base}/listing/${l.id}`, siteName: process.env.APP_NAME || "Moovin", images },
    twitter: { card: images ? "summary_large_image" : "summary", title, description },
  };
}

// Public listing page: the tour (or a drawing until there is one), key facts, full monthly cost and safety notes.
export default async function ListingPage({ params, searchParams }: Props) {
  const work = (await searchParams)?.work;
  const l = load((await params).id, true);
  if (!l) notFound();
  const user = await getCurrentUser();
  const { t, locale } = await getT(); // Part 32
  // Hidden while reports are checked: renters see a short notice; the owner and our team still see the page.
  if (l.under_review && user?.id !== l.owner_id && !user?.admin_role) {
    return (
      <div className="wrap page">
        <div className="narrow card card-pad empty">
          <h1 style={{ fontSize: "1.4rem" }}>This home is being checked</h1>
          <p className="muted">Our team is looking into reports about this listing. Please look at other homes for now.</p>
          <Link href="/rent" className="btn btn-primary">See other homes</Link>
        </div>
      </div>
    );
  }
  // Off the live site, sample homes' test-picture rooms show labelled sample photos instead (lib/samplePhotos.ts).
  const tour0 = publishedTour(l.id);
  const shown = tour0 && samplePhotosOn() ? withSampleRooms(tour0, l.id) : { tour: tour0, sampleScenes: [] as number[] };
  const tour = shown.tour;
  const planRow = db().prepare("SELECT data_json FROM floor_plans WHERE listing_id = ?").get(l.id) as { data_json: string } | undefined;
  const plan: FloorPlan | null = planRow ? JSON.parse(planRow.data_json) : null;
  const isOwner = user?.id === l.owner_id;
  // The exact address only while this renter has a confirmed visit (lib/visits.ts decides).
  const address = user && !isOwner ? addressForRenter(l.id, user.id) : null;
  const visit = user && !isOwner ? visitForPair(l.id, user.id, "renter") : null;
  const activeVisit = visit && (visit.status === "requested" || visit.status === "confirmed") ? { label: visit.slot_label, status: visit.status, awaiting: visit.awaiting } : null;
  const whatsappOn = user ? !!(db().prepare("SELECT whatsapp_opt_in FROM users WHERE id = ?").get(user.id) as { whatsapp_opt_in: number }).whatsapp_opt_in : false;

  const html = LOCALES[locale].html;
  const ptype = locale === "en" ? PROPERTY_TYPES[l.property_type].toLowerCase() : t(`ptype.${l.property_type}` as MessageKey);
  const furn = t(`furn.${l.furnishing}` as MessageKey);
  const prefs = parseJsonList(l.tenant_prefs) as (keyof typeof TENANT_PREFS)[];
  const amenities = parseJsonList(l.amenities) as (keyof typeof AMENITIES)[];
  // Grade A on the listing score (Part 13): complete, fairly priced, toured and answered quickly.
  const topListing = listingScoreFor(l.id)?.grade === "A";
  // Photos above the details (Part 21). Real homes on the live site show their tour (below); the demo and its
  // sample homes also get clearly labelled sample photos.
  const samplesShown = samplePhotosOn();
  const photos: MosaicPhoto[] = samplesShown ? samplePhotosFor(l).map((p) => ({ lg: p.lg, sm: p.sm, alt: p.alt })) : [];
  // Short stays (Part 30): a stay-only home, or a rental whose owner also hosts stays between tenants.
  const stayPrices = { price_hour: l.price_hour ?? null, price_night: l.price_night ?? null, price_month: l.price_month ?? null, min_hours: l.min_hours ?? 3 };
  const stayUnits = offeredUnits(stayPrices);
  const staysOn = (l.deal === "stay" || !!l.stays) && stayUnits.length > 0;
  const stayOnly = l.deal === "stay";
  const lead = leadStayPrice(stayPrices);
  const stayTags = parseJsonList(l.stay_tags ?? "[]") as (keyof typeof STAY_TAGS)[];
  const stayCard = staysOn ? (
    <div className="card card-pad stack stay-card" id="stay">
      <h2 style={{ fontSize: "1.15rem", margin: 0 }}>{stayOnly ? t("ld.bookStay") : t("ld.alsoStays")}</h2>
      <dl className="bill">
        {stayUnits.map((u) => {
          const rate = u === "hour" ? stayPrices.price_hour : u === "night" ? stayPrices.price_night : stayPrices.price_month;
          return <div key={u}><dt>{u === "hour" ? t("stay.byHourMin", { n: stayPrices.min_hours }) : u === "night" ? t("stay.byNight") : t("stay.byMonth")}</dt><dd>{rupees(rate ?? 0)} <small className="muted">{t(`per.${u}`)}</small></dd></div>;
        })}
        <div><dt>{t("stay.guests")}</dt><dd>{t("stay.upTo", { n: l.max_guests ?? 2 })}</dd></div>
        <div><dt>{t("stay.inOut")}</dt><dd>{l.checkin_time ?? "12:00"} · {l.checkout_time ?? "11:00"}</dd></div>
      </dl>
      {stayTags.length ? <div className="row">{stayTags.map((t) => STAY_TAGS[t] ? <span key={t} className="chip chip-brand">{STAY_TAGS[t]}</span> : null)}</div> : null}
      {isOwner ? null : (
        <StayBox listingId={l.id} units={stayUnits} prices={stayPrices} maxGuests={l.max_guests ?? 2} checkin={l.checkin_time ?? "12:00"}
          loggedIn={!!user} needsName={!!user && !user.name} today={todayIN()} label={t("stay.check")} />
      )}
      <p className="tiny muted" style={{ margin: 0 }}>{t("stay.note")}</p>
    </div>
  ) : null;
  const shareUrl = `${process.env.PUBLIC_URL || "http://localhost:3000"}/listing/${l.id}`;
  const shareText = stayOnly && lead ? `Stay in ${l.locality_name} from ${rupees(lead.rate)} ${PER[lead.unit]}: ${shareUrl}`
    : l.deal === "sale" && l.sale_price ? `${bhkLabel(l.bhk)} for sale in ${l.locality_name} at ${rupeesShort(l.sale_price)}: ${shareUrl}`
    : `${bhkLabel(l.bhk)} in ${l.locality_name} for ${rupees(l.rent)}/month. Take the tour: ${shareUrl}`;

  return (
    <div className="wrap page">
      {isOwner ? null : <TrackView listingId={l.id} />}
      {l.under_review ? <div className="banner banner-warn" role="status" style={{ marginBottom: 12 }}>Hidden from renters while our team checks reports about it.</div> : null}
      <p className="small">
        <Link href={`/rent?locality=${l.locality_slug}`}>← {t("ld.back", { area: l.locality_name ?? "" })}</Link>
      </p>

      {/* Part 21 (like Airbnb): the title first, then the photos, then two columns with the booking card. */}
      <header className="ld-head">
        {topListing ? <span className="chip top-listing" title="Complete details, a fair price, a tour and quick replies"><Star size={14} /> {t("ld.topListing")}</span> : null}
        <h1>{l.title}</h1>
        <p className="ld-sub">
          <span className="row" style={{ gap: 4 }}><Pin size={16} /> {l.locality_name}, {l.city}</span>
          {l.verified_tour ? <span className="ld-verified"><ShieldCheck size={15} /> {t("ld.verifiedTour")}</span> : null}
        </p>
      </header>

      {photos.length ? (
        <PhotoMosaic title={l.title} photos={photos} sample={samplesShown} morph={`home-${l.id}`}
          labels={{ sample: t("ph.sample"), showAll: t("ph.showAll"), count: t("ph.count", { n: photos.length }), close: t("ph.close") }} />
      ) : tour ? null : (
        <div className="card" style={{ overflow: "hidden" }}>
          <div className="listing-art" style={{ aspectRatio: "16 / 9" }}>
            <HomeArt seed={l.id} bhk={l.bhk} type={l.property_type} />
          </div>
          <div className="card-pad row" style={{ justifyContent: "space-between" }}>
            <span className="row small muted"><Spin360 /> {t("ld.noTour")}</span>
            <span className="chip">{t("ld.noTourChip")}</span>
          </div>
        </div>
      )}

      <div className="detail-grid ld-grid">
        <div className="stack">
          <section className="ld-highlights" aria-label="At a glance">
            <span><Bed size={22} /> <b>{bhkLabel(l.bhk)}</b> {ptype}</span>
            <span><Sofa size={22} /> <b>{furn}</b></span>
            {l.area_sqft ? <span><Area size={22} /> <b>{l.area_sqft.toLocaleString("en-IN")}</b> {t("unit.sqft")}</span> : null}
            <span><Calendar size={22} /> <b>{availableText(t, html, l.available_from)}</b></span>
          </section>

          <div className="ld-section">
            <p className="ld-desc">{l.description}</p>
          </div>

          {tour ? (
            <section className="ld-section stack" aria-labelledby="tour-h">
              <h2 id="tour-h">{t("ld.walk")}</h2>
              <TourBadge verified={!!l.verified_tour} capturedAt={l.tour_captured_at} rooms={tour.scenes.length} t={t} html={html} />
              <ListingTour listingId={l.id} tour={JSON.parse(JSON.stringify(tour))} plan={plan} sampleScenes={shown.sampleScenes} labels={{ look: t("tv.look"), stopLook: t("tv.stopLook"), drag: t("tv.drag"), sample: t("ph.sample") }} />
            </section>
          ) : null}

          <div className="ld-section">
            <h2 style={{ fontSize: "1.15rem" }}>{t("ld.keyFacts")}</h2>
            <dl className="kv">
              <div><dt>{t("kf.type")}</dt><dd>{bhkLabel(l.bhk)} {ptype}</dd></div>
              <div><dt>{t("kf.furnishing")}</dt><dd>{furn}</dd></div>
              {l.area_sqft ? <div><dt>{t("kf.area")}</dt><dd>{l.area_sqft.toLocaleString("en-IN")} {t("unit.sqft")}</dd></div> : null}
              <div><dt>{t("kf.bathrooms")}</dt><dd>{l.bathrooms}</dd></div>
              {l.floor !== null ? <div><dt>{t("kf.floor")}</dt><dd>{locale === "en" ? floorLabel(l.floor, l.total_floors) : `${l.floor}${l.total_floors ? ` / ${l.total_floors}` : ""}`}</dd></div> : null}
              <div><dt>{t("kf.moveIn")}</dt><dd>{availableText(t, html, l.available_from)}</dd></div>
              <div><dt>{t("kf.pets")}</dt><dd>{l.pets_allowed ? t("kf.allowed") : t("kf.notAllowed")}</dd></div>
              <div><dt>{t("kf.listed")}</dt><dd>{dateText(html, l.published_at)}</dd></div>
              {l.last_confirmed_at ? <div><dt>{t("kf.confirmed")}</dt><dd>{t("kf.confirmedVal", { when: agoText(t, l.last_confirmed_at) })}</dd></div> : null}
            </dl>
          </div>

          <LivingHere l={l} work={work} />

          <div className="ld-section">
            {l.deal === "sale" || l.deal === "stay" ? null : (<>
            <h2 style={{ fontSize: "1.15rem" }}>{t("ld.prefers")}</h2>
            <PrefList items={prefs} t={t} />
            </>)}
            {amenities.length ? (
              <>
                <h2 style={{ fontSize: "1.15rem", marginTop: 20 }}>{t("ld.amenities")}</h2>
                <AmenityList items={amenities} t={t} />
              </>
            ) : null}
          </div>

          <div className="ld-section">
            <h2 style={{ fontSize: "1.15rem" }}>{t("ld.location")}</h2>
            {address ? (
              <div className="address-box">
                <div><b>Exact address</b> <span className="chip chip-verified">Visit confirmed</span></div>
                <div>{address.address_line || "The owner hasn't typed the address. Use the directions link."}</div>
                {address.directions ? <a className="btn btn-secondary btn-sm" href={address.directions} target="_blank" rel="noopener noreferrer">Get directions</a> : null}
                <p className="tiny muted" style={{ margin: 0 }}>Shown until the end of the day after your visit. Please keep it private.</p>
              </div>
            ) : (
              <p className="row muted" style={{ alignItems: "flex-start", flexWrap: "nowrap" }}>
                <Lock size={20} />
                <span>
                  {t("ld.privateLoc")}
                </span>
              </p>
            )}
          </div>
        </div>

        <aside className="stack sticky-side">
          <div className="card card-pad stack">
            {stayOnly && lead ? (
              <div className="price" style={{ fontSize: "1.7rem" }}>{rupees(lead.rate)} <small>{t(`per.${lead.unit}`)}</small></div>
            ) : l.deal === "sale" && l.sale_price ? (
              <>
                <span className="chip chip-sale">{t("ld.forSale")}</span>
                <div className="price" style={{ fontSize: "1.7rem" }}>{rupeesShort(l.sale_price)}</div>
                <dl className="bill">
                  <div><dt>{t("ld.asking")}</dt><dd>{rupees(l.sale_price)}</dd></div>
                  {l.area_sqft ? <div><dt>{t("ld.perSqft")}</dt><dd>{rupees(Math.round(l.sale_price / l.area_sqft))}</dd></div> : null}
                  <div><dt>{t("ld.maintenance")}</dt><dd>{l.maintenance ? `${rupees(l.maintenance)} ${t("per.month")}` : "Not given"}</dd></div>
                </dl>
              </>
            ) : (<>
            <div className="price" style={{ fontSize: "1.7rem" }}>
              {rupees(l.rent)} <small>{t("ld.perMonth")}</small>
            </div>
            <dl className="bill">
              <div><dt>{t("ld.rentLabel")}</dt><dd>{rupees(l.rent)}</dd></div>
              <div><dt>{t("ld.maintenance")}</dt><dd>{l.maintenance ? rupees(l.maintenance) : t("ld.included")}</dd></div>
              <div className="bill-total"><dt>{t("ld.payMonthly")}</dt><dd>{rupees(monthlyTotal(l.rent, l.maintenance))}</dd></div>
              <div><dt>{t("ld.deposit")} <small className="muted">({locale === "en" ? depositMonths(l.rent, l.deposit) : l.rent ? t(Math.round((l.deposit / l.rent) * 2) / 2 === 1 ? "dep.month" : "dep.months", { n: Math.round((l.deposit / l.rent) * 2) / 2 }) : ""})</small></dt><dd>{rupees(l.deposit)}</dd></div>
              <div className="bill-total"><dt>{t("ld.cashMoveIn")}</dt><dd>{rupeesShort(moveInCost(l.rent, l.maintenance, l.deposit))}</dd></div>
            </dl>
            </>)}
            {isOwner ? (
              <Link href={`/owner/listings/${l.id}`} className="btn btn-primary btn-block">{t("ld.manage")}</Link>
            ) : (
              <ContactOwner
                listingId={l.id}
                loggedIn={!!user}
                needsName={!!user && !user.name}
                whatsappOn={whatsappOn}
                conversationId={user ? conversationFor(l.id, user.id) : null}
                activeVisit={stayOnly ? null : activeVisit}
                visits={!stayOnly}
                labels={{ book: stayOnly ? "" : t("ld.bookVisit"), message: t("ld.message"), openChat: t("ld.openChat"), private: t("ld.phonePrivate") }}
                msgs={locale === "en" ? undefined : subset(locale, ["vis.", "q.", "pref."])}
              />
            )}
            <SaveButton listingId={l.id} saved={user ? savedIds(user.id).has(l.id) : null} variant="full" labels={{ add: t("save.add"), added: t("save.added"), short: t("save.short") }} />
            <a
              className="btn btn-whatsapp btn-block"
              href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              {t("ld.share")}
            </a>
          </div>
          {stayCard}
          <ScamBanner />
          {isOwner ? null : (
            <div className="small" style={{ margin: 0, textAlign: "center" }}>
              <ReportButton kind="home" listingId={l.id} loggedIn={!!user} reasons={HOME_REASONS} label={t("rep.home")} />
            </div>
          )}
        </aside>
      </div>
      {isOwner || l.under_review ? null : (
        <MobileBookBar
          listingId={l.id}
          monthly={stayOnly && lead ? rupees(lead.rate) : l.deal === "sale" && l.sale_price ? rupeesShort(l.sale_price) : rupees(monthlyTotal(l.rent, l.maintenance))}
          unit={stayOnly && lead ? t(`per.${lead.unit}`) : l.deal === "sale" ? t("bar.asking") : undefined}
          labels={{ allIn: t("bar.allIn"), aria: t("bar.aria"), book: t("ld.bookVisit"), stay: t("ld.bookStay"), confirmed: t("bar.confirmed"), requested: t("bar.requested"), message: t("ld.message") }}
          stay={stayOnly}
          loggedIn={!!user}
          conversationId={user ? conversationFor(l.id, user.id) : null}
          activeVisit={activeVisit ? { label: activeVisit.label, status: activeVisit.status } : null}
        />
      )}
    </div>
  );
}
