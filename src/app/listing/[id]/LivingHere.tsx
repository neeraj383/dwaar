import { db } from "@/lib/db";
import { commute, HUBS, hubBySlug } from "@/lib/commute";
import { fairRent } from "@/lib/fairRent";
import { FACING, type ListingRow } from "@/lib/listing";
import { rupees } from "@/lib/money";
import { ESSENTIALS } from "@/lib/searchFilters";

// "Living here" (Part 28): the fair-rent meter, Bengaluru essentials and the commute check, on a home's page.
// Server-rendered, with no JavaScript: the commute check is a plain form that reloads the page with ?work=.
export function LivingHere({ l, work }: { l: ListingRow; work?: string }) {
  const total = l.rent + l.maintenance;
  const others = (db()
    .prepare(`SELECT l.rent + l.maintenance AS t FROM listings l JOIN localities loc ON loc.id = l.locality_id
              WHERE loc.slug = ? AND l.bhk = ? AND l.status = 'live' AND l.under_review = 0 AND l.id != ?`)
    .all(l.locality_slug, l.bhk, l.id) as { t: number }[]).map((r) => r.t);
  const fair = fairRent(total, others);
  const forSale = l.deal === "sale" || l.deal === "stay"; // Part 29/30: the fair-rent meter is about monthly rent
  const amenities = new Set<string>(JSON.parse(l.amenities || "[]"));
  const essentials = Object.values(ESSENTIALS).filter((e) => amenities.has(e.amenity)).map((e) => e.label);
  const facing = l.facing && l.facing in FACING ? FACING[l.facing as keyof typeof FACING] : null;
  const hub = hubBySlug(work);
  const trip = hub && l.blur_lat !== null && l.blur_lng !== null ? commute(l.blur_lat, l.blur_lng, hub) : null;
  // Where the marker sits on the meter: 15% below the usual total at the left edge, 15% above at the right.
  const pos = fair.verdict === "few" ? 50 : Math.max(4, Math.min(96, 50 + (fair.pct / 15) * 46));

  return (
    <section className="ld-section stack living" aria-labelledby="living-h">
      <h2 id="living-h" style={{ fontSize: "1.15rem" }}>Living here</h2>

      {forSale ? null : <div className="living-card">
        <b>Is the rent fair?</b>
        {fair.verdict === "few" ? (
          <p className="small muted" style={{ margin: 0 }}>Not enough similar homes in {l.locality_name} yet to compare (we need at least 3).</p>
        ) : (
          <>
            <div className="fair-meter" role="img" aria-label={`Rent compared with ${fair.n} similar homes: ${fair.verdict === "usual" ? "about usual" : fair.verdict}`}>
              <span className="fair-track" />
              <span className="fair-dot" style={{ left: `${pos}%` }} />
            </div>
            <div className="fair-ends tiny muted" aria-hidden="true"><span>Lower</span><span>Usual</span><span>Higher</span></div>
            <p className="small" style={{ margin: 0 }}>
              {fair.verdict === "usual"
                ? <>About the usual for a {l.bhk || 1}-bedroom home in {l.locality_name}.</>
                : <><b className={fair.verdict === "below" ? "fair-good" : "fair-high"}>{rupees(Math.abs(fair.diff))} {fair.verdict === "below" ? "below" : "above"}</b> the usual {rupees(fair.median)} a month for similar homes in {l.locality_name}.</>}
              <span className="tiny muted"> Compared with {fair.n} live homes of the same size, rent + maintenance.</span>
            </p>
          </>
        )}
      </div>}

      {essentials.length || facing ? (
        <div className="living-card">
          <b>Bengaluru essentials</b>
          <div className="row" style={{ gap: 6 }}>
            {essentials.map((e) => <span key={e} className="chip chip-ess">✓ {e}</span>)}
            {facing ? <span className="chip chip-ess">🧭 {facing}-facing</span> : null}
          </div>
        </div>
      ) : null}

      <form className="living-card" method="get" action={`/listing/${l.id}`}>
        <label htmlFor="work-hub"><b>Your commute</b> <span className="tiny muted">(rush-hour estimate)</span></label>
        <div className="row" style={{ gap: 8, flexWrap: "nowrap" }}>
          <select id="work-hub" name="work" className="select" defaultValue={hub?.slug ?? ""} style={{ flex: 1, minWidth: 0 }}>
            <option value="">Where do you go every day?</option>
            {HUBS.map((h) => <option key={h.slug} value={h.slug}>{h.name}</option>)}
          </select>
          <button className="btn btn-secondary btn-sm">Check</button>
        </div>
        {trip && hub ? (
          <p className="small" style={{ margin: 0 }}>
            <b>About {trip.minutes} min</b> to {hub.name} at rush hour (about {trip.km} km by road).
            <span className="tiny muted"> Worked out from the area's approximate point, not live traffic.</span>
          </p>
        ) : null}
      </form>
    </section>
  );
}
