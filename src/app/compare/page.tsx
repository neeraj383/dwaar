import Link from "next/link";
import { HomeArt } from "@/components/HomeArt";
import { AMENITIES, FURNISHING, TENANT_PREFS, bhkLabel, floorLabel, parseJsonList, type ListingRow } from "@/lib/listing";
import { moveInCost, monthlyTotal, rupees, rupeesShort } from "@/lib/money";
import { publicListing } from "@/lib/queries";
import { availableLabel, daysAgo } from "@/lib/time";
import { coversFor } from "@/lib/tours";
import { leadPhoto } from "@/lib/samplePhotos";

export const dynamic = "force-dynamic";
export const metadata = { title: "Compare homes" };

type Row = { label: string; values: (string | number)[]; best?: number[] };

// Up to 3 homes side by side. Works for anyone (shared links too); the best value in a row gets a star.
export default async function ComparePage({ searchParams }: { searchParams: Promise<{ ids?: string }> }) {
  const { ids = "" } = await searchParams;
  const wanted = [...new Set(ids.split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 3);
  const homes = wanted.map((id) => publicListing(id)).filter((l): l is ListingRow => !!l);
  const covers = coversFor(homes.map((h) => h.id));

  if (homes.length < 2) {
    return (
      <div className="wrap page">
        <div className="narrow card card-pad empty">
          <h1 style={{ fontSize: "1.4rem" }}>Pick 2 or 3 homes to compare</h1>
          <p className="muted">{wanted.length > homes.length ? "Some of these homes aren't available any more. " : ""}Save homes to your shortlist, then tick the ones to compare.</p>
          <Link href="/shortlist" className="btn btn-primary">Go to your shortlist</Link>
        </div>
      </div>
    );
  }

  // Index of the lowest (or highest) value in a list, marked Best.
  const bestOf = (vals: (number | null)[], low = true) => {
    const ok = vals.filter((v): v is number => v !== null);
    if (ok.length < 2 || new Set(ok).size === 1) return [];
    const target = low ? Math.min(...ok) : Math.max(...ok);
    return vals.flatMap((v, i) => (v === target ? [i] : []));
  };
  const monthly = homes.map((h) => monthlyTotal(h.rent, h.maintenance));
  const movein = homes.map((h) => moveInCost(h.rent, h.maintenance, h.deposit));
  const area = homes.map((h) => h.area_sqft);
  const perSqft = homes.map((h) => (h.area_sqft ? Math.round(monthlyTotal(h.rent, h.maintenance) / h.area_sqft) : null));
  const amen = homes.map((h) => new Set(parseJsonList(h.amenities)));
  const allAmen = Object.keys(AMENITIES).filter((a) => amen.some((s) => s.has(a)));

  const rows: Row[] = [
    { label: "You pay each month", values: monthly.map(rupees), best: bestOf(monthly) },
    { label: "Rent + maintenance", values: homes.map((h) => `${rupees(h.rent)} + ${rupees(h.maintenance)}`) },
    { label: "Cash to move in", values: movein.map(rupeesShort), best: bestOf(movein) },
    { label: "Deposit", values: homes.map((h) => rupeesShort(h.deposit)) },
    { label: "Size", values: homes.map((h) => bhkLabel(h.bhk) + (h.area_sqft ? ` · ${h.area_sqft.toLocaleString("en-IN")} sq ft` : "")), best: bestOf(area, false) },
    { label: "Per sq ft each month", values: perSqft.map((v) => (v === null ? "–" : `₹${v}`)), best: bestOf(perSqft) },
    { label: "Furnishing", values: homes.map((h) => FURNISHING[h.furnishing]) },
    { label: "Floor", values: homes.map((h) => floorLabel(h.floor, h.total_floors) || "–") },
    { label: "Move in", values: homes.map((h) => availableLabel(h.available_from)) },
    { label: "Who can rent", values: homes.map((h) => parseJsonList(h.tenant_prefs).map((p) => TENANT_PREFS[p as keyof typeof TENANT_PREFS]).join(", ")) },
    { label: "Pets", values: homes.map((h) => (h.pets_allowed ? "Allowed" : "No")) },
    { label: "Tour", values: homes.map((h) => (h.verified_tour ? `Verified, ${daysAgo(h.tour_captured_at)}` : covers.has(h.id) ? "Tour, not verified" : "No tour yet")) },
    ...allAmen.map((a) => ({ label: AMENITIES[a as keyof typeof AMENITIES], values: amen.map((s) => (s.has(a) ? "Yes" : "–")) })),
  ];

  const base = process.env.PUBLIC_URL || "http://localhost:3000";
  const share = `Which one should we pick? ${homes.map((h) => `${bhkLabel(h.bhk)} in ${h.locality_name} (${rupees(monthlyTotal(h.rent, h.maintenance))}/month)`).join(" vs ")}: ${base}/compare?ids=${homes.map((h) => h.id).join(",")}`;

  return (
    <div className="wrap page stack">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h1 style={{ fontSize: "1.5rem", margin: 0 }}>Compare {homes.length} homes</h1>
        <a className="btn btn-whatsapp btn-sm" href={`https://wa.me/?text=${encodeURIComponent(share)}`} target="_blank" rel="noopener noreferrer">Ask family on WhatsApp</a>
      </div>
      <div className="compare" style={{ "--n": homes.length } as React.CSSProperties}>
        <div className="compare-heads">
          {homes.map((h) => {
            const c = covers.get(h.id);
            const photo = leadPhoto(h, c ? c.sm ?? c.lg : null);
            return (
              <div key={h.id} className="compare-head">
                {photo ? <img src={photo} alt="" /> : <div className="art"><HomeArt seed={h.id} bhk={h.bhk} type={h.property_type} /></div>}
                <Link href={`/listing/${h.id}`}>{bhkLabel(h.bhk)} · {h.locality_name}</Link>
              </div>
            );
          })}
        </div>
        {rows.map((r) => (
          <div key={r.label} className="compare-row">
            <b>{r.label}</b>
            <div className="compare-vals">
              {r.values.map((v, i) => <span key={i} className={r.best?.includes(i) ? "best" : undefined}>{v}</span>)}
            </div>
          </div>
        ))}
      </div>
      <p className="tiny muted">The best value in each row is marked Best. Amounts are what the owners entered; check them during your visit.</p>
    </div>
  );
}
