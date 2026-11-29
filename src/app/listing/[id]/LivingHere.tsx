import { db } from "@/lib/db";
import { commute, HUBS, hubBySlug } from "@/lib/commute";
import { fairRent } from "@/lib/fairRent";
import { FACING, type ListingRow } from "@/lib/listing";
import { rupees } from "@/lib/money";
import { ESSENTIALS } from "@/lib/searchFilters";
import { getT } from "@/lib/i18n/server";
import { Check, Compass } from "@/components/Icons";
import type { MessageKey } from "@/lib/i18n";

// Shows a sentence with one part (the amount) in bold, whatever the language's word order.
function withBold(text: string, part: string, cls: string) {
  const i = text.indexOf(part);
  return i < 0 ? text : <>{text.slice(0, i)}<b className={cls || undefined}>{part}</b>{text.slice(i + part.length)}</>;
}

// "Living here" (Part 28): the fair-rent meter, Bengaluru essentials and the commute check, on a home's page.
// Server-rendered, with no JavaScript: the commute check is a plain form that reloads the page with ?work=.
export async function LivingHere({ l, work }: { l: ListingRow; work?: string }) {
  const { t } = await getT(); // Part 33: in the visitor's language
  const total = l.rent + l.maintenance;
  const others = (db()
    .prepare(`SELECT l.rent + l.maintenance AS t FROM listings l JOIN localities loc ON loc.id = l.locality_id
              WHERE loc.slug = ? AND l.bhk = ? AND l.status = 'live' AND l.under_review = 0 AND l.id != ?`)
    .all(l.locality_slug, l.bhk, l.id) as { t: number }[]).map((r) => r.t);
  const fair = fairRent(total, others);
  const forSale = l.deal === "sale" || l.deal === "stay"; // Part 29/30: the fair-rent meter is about monthly rent
  const amenities = new Set<string>(JSON.parse(l.amenities || "[]"));
  const essentials = Object.entries(ESSENTIALS).filter(([, e]) => amenities.has(e.amenity)).map(([k]) => t(`ess.${k}` as MessageKey));
  const facing = l.facing && l.facing in FACING ? t(`face.${l.facing}` as MessageKey) : null;
  const hub = hubBySlug(work);
  const trip = hub && l.blur_lat !== null && l.blur_lng !== null ? commute(l.blur_lat, l.blur_lng, hub) : null;
  // Where the marker sits on the meter: 15% below the usual total at the left edge, 15% above at the right.
  const pos = fair.verdict === "few" ? 50 : Math.max(4, Math.min(96, 50 + (fair.pct / 15) * 46));

  return (
    <section className="ld-section stack living" aria-labelledby="living-h">
      <h2 id="living-h" style={{ fontSize: "1.15rem" }}>{t("liv.title")}</h2>

      {forSale ? null : <div className="living-card">
        <b>{t("liv.fair")}</b>
        {fair.verdict === "few" ? (
          <p className="small muted" style={{ margin: 0 }}>{t("liv.few", { area: l.locality_name ?? "" })}</p>
        ) : (
          <>
            <div className="fair-meter" role="img" aria-label={`${t("liv.meterAria", { n: fair.n })}: ${t(fair.verdict === "usual" ? "liv.usual" : fair.verdict === "below" ? "liv.lower" : "liv.higher")}`}>
              <span className="fair-track" />
              <span className="fair-dot" style={{ left: `${pos}%` }} />
            </div>
            <div className="fair-ends tiny muted" aria-hidden="true"><span>{t("liv.lower")}</span><span>{t("liv.usual")}</span><span>{t("liv.higher")}</span></div>
            <p className="small" style={{ margin: 0 }}>
              {fair.verdict === "usual"
                ? t("liv.usualFor", { bhk: l.bhk || 1, area: l.locality_name ?? "" })
                : withBold(t(fair.verdict === "below" ? "liv.belowFull" : "liv.aboveFull", { amount: rupees(Math.abs(fair.diff)), median: rupees(fair.median), area: l.locality_name ?? "" }), rupees(Math.abs(fair.diff)), fair.verdict === "below" ? "fair-good" : "fair-high")}
              <span className="tiny muted"> {t("liv.compared", { n: fair.n })}</span>
            </p>
          </>
        )}
      </div>}

      {essentials.length || facing ? (
        <div className="living-card">
          <b>{t("flt.essentials")}</b>
          <div className="row" style={{ gap: 6 }}>
            {essentials.map((e) => <span key={e} className="chip chip-ess"><Check size={14} /> {e}</span>)}
            {facing ? <span className="chip chip-ess"><Compass size={14} /> {t("liv.facing", { dir: facing })}</span> : null}
          </div>
        </div>
      ) : null}

      <form className="living-card" method="get" action={`/listing/${l.id}`}>
        <label htmlFor="work-hub"><b>{t("liv.commute")}</b> <span className="tiny muted">{t("flt.rush")}</span></label>
        <div className="row" style={{ gap: 8 }}>
          {/* Wraps to its own line on narrow phones so the question is never cut off. */}
          <select id="work-hub" name="work" className="select" defaultValue={hub?.slug ?? ""} style={{ flex: "1 1 250px", minWidth: 0 }}>
            <option value="">{t("flt.everyDay")}</option>
            {HUBS.map((h) => <option key={h.slug} value={h.slug}>{h.name}</option>)}
          </select>
          <button className="btn btn-secondary btn-sm">{t("liv.check")}</button>
        </div>
        {trip && hub ? (
          <p className="small" style={{ margin: 0 }}>
            {withBold(t("liv.trip", { min: trip.minutes, hub: hub.name, km: trip.km }), String(trip.minutes), "")}
            <span className="tiny muted"> {t("liv.estimate")}</span>
          </p>
        ) : null}
      </form>
    </section>
  );
}
