"use client";
import { scrollBehavior } from "@/lib/client/motion";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AMENITIES, FACING, FURNISHING, PROPERTY_TYPES, STAY_TAGS, TENANT_PREFS } from "@/lib/listing";
import { DEALS_OPEN } from "@/lib/listingInput";
import { MapPicker } from "./MapPicker";

type Locality = { id: number; name: string; lat: number; lng: number };

export type FormListing = {
  id: number;
  status: string;
  title: string;
  description: string | null;
  property_type: string;
  bhk: number;
  bathrooms: number;
  rent: number;
  deposit: number;
  maintenance: number;
  area_sqft: number | null;
  floor: number | null;
  total_floors: number | null;
  furnishing: string;
  facing: string | null;
  deal: "rent" | "sale" | "stay";
  sale_price: number | null;
  // Short stays (Part 30): a stay-only home, or a rental that also hosts stays ("stays").
  stays: boolean;
  price_hour: number | null;
  price_night: number | null;
  price_month: number | null;
  min_hours: number;
  max_guests: number;
  stay_tags: string[];
  checkin_time: string;
  checkout_time: string;
  available_from: string | null;
  tenant_prefs: string[];
  pets_allowed: boolean;
  amenities: string[];
  locality_id: number | null;
  address_line: string | null;
  lat: number | null;
  lng: number | null;
  blur_lat: number | null;
  blur_lng: number | null;
  draft_step: number;
  needs_owner_check: boolean;
};

// admin (Part 33): our team edits through /api/admin/listings/:id; no Publish button, and Back/Done go to the admin page.
type Props = { initial: FormListing; localities: Locality[]; initialMissing: string[]; today: string; admin?: boolean };

const STEPS = ["The home", "Location", "Rent & move-in", "Who can rent", "Describe & publish"];
// Part 29: a home for sale has a price step and no "who can rent".
const SALE_STEPS = ["The home", "Location", "Price", "Amenities", "Describe & publish"];
// Part 30: a stay-only home has stay prices and house rules instead of rent and "who can rent".
const STAY_STEPS = ["The home", "Location", "Stay prices", "Guests & rules", "Describe & publish"];
const STAY_STEP_FIELDS: string[][] = [
  ["property type", "BHK", "furnishing"],
  ["locality", "map pin"],
  ["a stay price", "first available date"],
  [],
  ["title", "description"],
];
const HALF_HOURS = Array.from({ length: 48 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`);
const BHK_OPTIONS: [number, string][] = [[0, "1 RK"], [1, "1 BHK"], [2, "2 BHK"], [3, "3 BHK"], [4, "4 BHK"], [5, "5+ BHK"]];
// Which "missing" items belong to which step, to mark steps as done.
const STEP_FIELDS: string[][] = [
  ["property type", "BHK", "furnishing"],
  ["locality", "map pin"],
  ["rent", "deposit", "move-in date"],
  ["who can rent"],
  ["title", "description"],
];
const SALE_STEP_FIELDS: string[][] = [
  ["property type", "BHK", "furnishing"],
  ["locality", "map pin"],
  ["sale price", "ready-to-move date"],
  [],
  ["title", "description"],
];

type SaveState = "saved" | "saving" | "error" | "offline";

const inr = (n: number) => "₹" + n.toLocaleString("en-IN");
const digits = (s: string) => {
  const d = s.replace(/[^\d]/g, "");
  return d === "" ? null : Number(d);
};

// The 5-step listing form. Every change is saved automatically (a draft can be left half-done).
export function ListingForm({ initial, localities, initialMissing, today, admin = false }: Props) {
  const api = admin ? `/api/admin/listings/${initial.id}` : `/api/owner/listings/${initial.id}`;
  const back = admin ? `/admin/listings/${initial.id}` : `/owner/listings/${initial.id}`;
  const [l, setL] = useState(initial);
  const [step, setStep] = useState(Math.min(Math.max(initial.draft_step, 1), 5));
  const [missing, setMissing] = useState(initialMissing);
  const [save, setSave] = useState<SaveState>("saved");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const pending = useRef<Record<string, unknown>>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlight = useRef<Promise<boolean> | null>(null);
  const isDraft = l.status === "draft" || l.status === "rejected";

  // Sends everything waiting to be saved. Returns true when the server accepted it.
  const flush = useCallback(async (): Promise<boolean> => {
    if (inFlight.current) await inFlight.current;
    const body = pending.current;
    if (!Object.keys(body).length) return true;
    pending.current = {};
    setSave("saving");
    const run = (async () => {
      try {
        const res = await fetch(api, {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          // Keep these changes so they are sent again with the fix.
          pending.current = { ...body, ...pending.current };
          setError(data.error || "Couldn't save. Please check the highlighted step.");
          setSave("error");
          return false;
        }
        setError("");
        setMissing(data.missing);
        setL((cur) => ({ ...cur, blur_lat: data.listing.blur_lat, blur_lng: data.listing.blur_lng }));
        setSave(Object.keys(pending.current).length ? "saving" : "saved");
        return true;
      } catch {
        pending.current = { ...body, ...pending.current };
        setSave("offline");
        timer.current = setTimeout(() => void flush(), 5000);
        return false;
      }
    })();
    inFlight.current = run;
    const ok = await run;
    inFlight.current = null;
    return ok;
  }, [initial.id]);

  // Changes one field locally and queues it for saving.
  function set<K extends keyof FormListing>(key: K, value: FormListing[K]) {
    setL((cur) => ({ ...cur, [key]: value }));
    pending.current[key] = value;
    setSave("saving");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), 700);
  }

  // Warn before closing the tab with unsaved changes.
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (Object.keys(pending.current).length) e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  function goTo(n: number) {
    const next = Math.min(Math.max(n, 1), 5);
    setStep(next);
    pending.current.draft_step = next;
    void flush();
    window.scrollTo({ top: 0, behavior: scrollBehavior() });
  }

  async function submit() {
    setSubmitting(true);
    // Part 33: no title yet? Use the suggested one, so an owner can publish without writing one.
    if (!l.title.trim()) set("title", suggestTitle(l, localities.find((x) => x.id === l.locality_id)?.name));
    const ok = await flush();
    if (!ok) {
      setSubmitting(false);
      return;
    }
    const res = await fetch(`/api/owner/listings/${initial.id}/status`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ to: "live" }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.error || "Couldn't publish. Please try again.");
      setSubmitting(false);
      return;
    }
    window.location.href = `/owner/listings/${initial.id}?submitted=1`;
  }

  const locality = localities.find((x) => x.id === l.locality_id);
  const centre = useMemo(() => (locality ? { lat: locality.lat, lng: locality.lng } : { lat: 12.9716, lng: 77.5946 }), [locality]);
  const pin = useMemo(() => (l.lat !== null && l.lng !== null ? { lat: l.lat, lng: l.lng } : null), [l.lat, l.lng]);
  const blur = useMemo(() => (l.blur_lat !== null && l.blur_lng !== null ? { lat: l.blur_lat, lng: l.blur_lng } : null), [l.blur_lat, l.blur_lng]);

  // Picking a pin also suggests the nearest locality when none is chosen yet.
  function pickPin(p: { lat: number; lng: number }) {
    set("lat", Math.round(p.lat * 1e6) / 1e6);
    set("lng", Math.round(p.lng * 1e6) / 1e6);
    if (!l.locality_id) {
      const nearest = [...localities].sort(
        (a, b) => (a.lat - p.lat) ** 2 + (a.lng - p.lng) ** 2 - ((b.lat - p.lat) ** 2 + (b.lng - p.lng) ** 2),
      )[0];
      if (nearest) set("locality_id", nearest.id);
    }
  }

  const sale = l.deal === "sale";
  const stay = l.deal === "stay";
  const steps = sale ? SALE_STEPS : stay ? STAY_STEPS : STEPS;
  const stepDone = (i: number) => !(sale ? SALE_STEP_FIELDS : stay ? STAY_STEP_FIELDS : STEP_FIELDS)[i].some((f) => missing.includes(f));
  // The stay questions, shared by a stay-only home (steps 3 and 4) and a rental that also hosts stays (step 4).
  const stayPrices = (
    <>
      <p className="small muted" style={{ margin: 0 }}>Fill in one or more. Guests pick how they stay; you confirm each request, and they pay you at the home.</p>
      <div className="grid-2">
        <Field label="Per hour" optional><MoneyInput value={l.price_hour} onChange={(v) => set("price_hour", v)} placeholder="e.g. 400" /></Field>
        <Field label="Shortest stay (hours)">
          <div className="stepper">
            <button type="button" aria-label="One hour less" onClick={() => set("min_hours", Math.max(1, l.min_hours - 1))}>−</button>
            <output aria-live="polite">{l.min_hours}</output>
            <button type="button" aria-label="One hour more" onClick={() => set("min_hours", Math.min(12, l.min_hours + 1))}>+</button>
          </div>
        </Field>
      </div>
      <Field label="Per night" optional><MoneyInput value={l.price_night} onChange={(v) => set("price_night", v)} placeholder="e.g. 2500" /></Field>
      <Field label="Per month" optional><MoneyInput value={l.price_month} onChange={(v) => set("price_month", v)} placeholder="e.g. 45000" /></Field>
    </>
  );
  const stayRules = (
    <>
      <div className="grid-2">
        <Field label="Most guests">
          <div className="stepper">
            <button type="button" aria-label="One guest fewer" onClick={() => set("max_guests", Math.max(1, l.max_guests - 1))}>−</button>
            <output aria-live="polite">{l.max_guests}</output>
            <button type="button" aria-label="One guest more" onClick={() => set("max_guests", Math.min(20, l.max_guests + 1))}>+</button>
          </div>
        </Field>
        <div className="grid-2">
          <Field label="Check-in" htmlFor="f-in">
            <select id="f-in" className="select" value={l.checkin_time} onChange={(e) => set("checkin_time", e.target.value)}>{HALF_HOURS.map((t) => <option key={t}>{t}</option>)}</select>
          </Field>
          <Field label="Check-out" htmlFor="f-out">
            <select id="f-out" className="select" value={l.checkout_time} onChange={(e) => set("checkout_time", e.target.value)}>{HALF_HOURS.map((t) => <option key={t}>{t}</option>)}</select>
          </Field>
        </div>
      </div>
      <Field label="Guests and house rules" optional hint="Shown as badges; guests can search by them.">
        <div className="choices">
          {Object.entries(STAY_TAGS).map(([k, v]) => (
            <Choice key={k} on={l.stay_tags.includes(k)} onClick={() => set("stay_tags", toggle(l.stay_tags, k))}>{v}</Choice>
          ))}
        </div>
      </Field>
    </>
  );
  const titleSuggestion = suggestTitle(l, locality?.name);

  return (
    <div className="form-shell stack">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <Link href={back} className="small">{admin ? "← Back to the review page" : "← Back to this home"}</Link>
        <span className={`save-state ${save}`} aria-live="polite">
          {save === "saved" ? "All changes saved" : save === "saving" ? "Saving…" : save === "offline" ? "No internet. Will retry" : "Not saved"}
        </span>
      </div>

      <nav className="progress" aria-label="Steps">
        {steps.map((name, i) => (
          <button key={name} type="button" onClick={() => goTo(i + 1)} aria-current={step === i + 1 ? "step" : undefined} className={stepDone(i) ? "done" : ""}>
            <span />
            <small>{name}</small>
          </button>
        ))}
      </nav>

      <div>
        <p className="tiny muted" style={{ margin: 0 }}>Step {step} of 5</p>
        {admin ? <h3 style={{ fontSize: "1.3rem", margin: 0 }}>{steps[step - 1]}</h3> : <h1 style={{ fontSize: "1.5rem" }}>{steps[step - 1]}</h1>}
      </div>

      {l.needs_owner_check ? (
        <div className="banner banner-info">Our team added these details from what you shared. Please check each step, then submit.</div>
      ) : null}
      {error ? <div className="banner banner-warn" role="alert">{error}</div> : null}

      {step === 1 && (
        <div className="card card-pad stack">
          <Field label="What do you want to do?">
            <div className="choices">
              {Object.entries(DEALS_OPEN).map(([k, v]) => (
                <Choice key={k} on={l.deal === k} onClick={() => set("deal", k as "rent" | "sale" | "stay")}>{v}</Choice>
              ))}
            </div>
          </Field>
          <Field label="Type of home">
            <div className="choices">
              {Object.entries(PROPERTY_TYPES).map(([k, v]) => (
                <Choice key={k} on={l.property_type === k} onClick={() => set("property_type", k)}>{v}</Choice>
              ))}
            </div>
          </Field>
          <Field label="Size">
            <div className="choices">
              {BHK_OPTIONS.map(([n, label]) => (
                <Choice key={n} on={l.bhk === n} onClick={() => set("bhk", n)}>{label}</Choice>
              ))}
            </div>
          </Field>
          <Field label="Furnishing">
            <div className="choices">
              {Object.entries(FURNISHING).map(([k, v]) => (
                <Choice key={k} on={l.furnishing === k} onClick={() => set("furnishing", k)}>{v}</Choice>
              ))}
            </div>
          </Field>
          <Field label="Which way does the main door face?" optional>
            <div className="choices">
              {Object.entries(FACING).map(([k, v]) => (
                <Choice key={k} on={l.facing === k} onClick={() => set("facing", l.facing === k ? null : k)}>{v}</Choice>
              ))}
            </div>
          </Field>
          <div className="grid-2">
            <Field label="Bathrooms">
              <div className="stepper">
                <button type="button" aria-label="One less bathroom" onClick={() => set("bathrooms", Math.max(1, l.bathrooms - 1))}>−</button>
                <output aria-live="polite">{l.bathrooms}</output>
                <button type="button" aria-label="One more bathroom" onClick={() => set("bathrooms", Math.min(10, l.bathrooms + 1))}>+</button>
              </div>
            </Field>
            <Field label="Area (sq ft)" optional htmlFor="f-area">
              <input id="f-area" className="input" inputMode="numeric" placeholder="e.g. 1100" value={l.area_sqft ?? ""} onChange={(e) => set("area_sqft", digits(e.target.value))} />
            </Field>
          </div>
          <div className="grid-2">
            <Field label="Floor" optional hint="0 for ground floor" htmlFor="f-floor">
              <input id="f-floor" className="input" inputMode="numeric" placeholder="e.g. 3" value={l.floor ?? ""} onChange={(e) => set("floor", digits(e.target.value))} />
            </Field>
            <Field label="Floors in building" optional htmlFor="f-floors">
              <input id="f-floors" className="input" inputMode="numeric" placeholder="e.g. 5" value={l.total_floors ?? ""} onChange={(e) => set("total_floors", digits(e.target.value))} />
            </Field>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="card card-pad stack">
          <Field label="Locality">
            <select className="select" value={l.locality_id ?? ""} onChange={(e) => set("locality_id", e.target.value ? Number(e.target.value) : null)}>
              <option value="">Choose a locality</option>
              {localities.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </Field>
          <Field label="Pin your home on the map" hint="Tap the map or drag the pin onto your building.">
            <MapPicker pin={pin} blur={blur} centre={centre} onPick={pickPin} />
          </Field>
          <div className="banner banner-info small">
            Your exact pin and address stay private. Renters see only the shaded area until you confirm their visit.
          </div>
          <Field label="Flat number and street" optional hint="Shared only with renters whose visit you confirm.">
            <input className="input" placeholder="e.g. Flat 302, 14th Cross, Sector 2" value={l.address_line ?? ""} maxLength={200} onChange={(e) => set("address_line", e.target.value)} />
          </Field>
        </div>
      )}

      {step === 3 && sale && (
        <div className="card card-pad stack">
          <Field label="Sale price" hint="The full asking price in rupees.">
            <MoneyInput value={l.sale_price} onChange={(v) => set("sale_price", v)} placeholder="e.g. 12500000" />
          </Field>
          <Field label="Maintenance per month" optional>
            <MoneyInput value={l.maintenance} onChange={(v) => set("maintenance", v ?? 0)} placeholder="e.g. 3500" />
          </Field>
          <Field label="Ready to move in from">
            <input className="input" type="date" min={today} value={l.available_from ?? ""} onChange={(e) => set("available_from", e.target.value || null)} />
            <div className="quick">
              <button type="button" onClick={() => set("available_from", today)}>Ready now</button>
            </div>
          </Field>
          {l.sale_price ? (
            <ul className="summary-list" aria-label="What buyers will see">
              <li><span>Asking price</span><span>{inr(l.sale_price)}</span></li>
              {l.area_sqft ? <li><span>Price per sq ft</span><span>{inr(Math.round(l.sale_price / l.area_sqft))}</span></li> : null}
            </ul>
          ) : null}
        </div>
      )}

      {step === 3 && stay && (
        <div className="card card-pad stack">
          {stayPrices}
          <Field label="Open for guests from">
            <input className="input" type="date" min={today} value={l.available_from ?? ""} onChange={(e) => set("available_from", e.target.value || null)} />
            <div className="quick"><button type="button" onClick={() => set("available_from", today)}>From today</button></div>
          </Field>
        </div>
      )}

      {step === 3 && !sale && !stay && (
        <div className="card card-pad stack">
          <Field label="Monthly rent">
            <MoneyInput value={l.rent || null} onChange={(v) => set("rent", v ?? 0)} placeholder="e.g. 28000" />
          </Field>
          <Field label="Maintenance per month" hint="Enter 0 if it's included in the rent.">
            <MoneyInput value={l.maintenance} onChange={(v) => set("maintenance", v ?? 0)} placeholder="e.g. 2500" />
          </Field>
          <Field label="Security deposit">
            <MoneyInput value={l.deposit || null} onChange={(v) => set("deposit", v ?? 0)} placeholder="e.g. 150000" />
            {l.rent ? (
              <div className="quick" aria-label="Deposit in months of rent">
                {[2, 3, 6, 10].map((m) => (
                  <button key={m} type="button" onClick={() => set("deposit", l.rent * m)}>{m} months</button>
                ))}
              </div>
            ) : null}
          </Field>
          <Field label="Free to move in from">
            <input className="input" type="date" min={today} value={l.available_from ?? ""} onChange={(e) => set("available_from", e.target.value || null)} />
            <div className="quick">
              <button type="button" onClick={() => set("available_from", today)}>Right now</button>
            </div>
          </Field>
          {l.rent ? (
            <ul className="summary-list" aria-label="What renters will see">
              <li><span>Renter pays each month</span><span>{inr(l.rent + (l.maintenance || 0))}</span></li>
              <li><span>Cash to move in (deposit + first month)</span><span>{inr(l.deposit + l.rent + (l.maintenance || 0))}</span></li>
            </ul>
          ) : null}
        </div>
      )}

      {step === 4 && (
        <div className="card card-pad stack">
          {stay ? stayRules : null}
          {sale || stay ? null : <><Field label="Who can rent" hint="Pick all that you're happy with.">
            <div className="quick"><button type="button" onClick={() => set("tenant_prefs", Object.keys(TENANT_PREFS))}>Anyone</button></div>
            <div className="choices">
              {Object.entries(TENANT_PREFS).map(([k, v]) => (
                <Choice key={k} on={l.tenant_prefs.includes(k)} onClick={() => set("tenant_prefs", toggle(l.tenant_prefs, k))}>{v}</Choice>
              ))}
            </div>
          </Field>
          <Field label="Pets">
            <div className="choices">
              <Choice on={l.pets_allowed} onClick={() => set("pets_allowed", true)}>Pets allowed</Choice>
              <Choice on={!l.pets_allowed} onClick={() => set("pets_allowed", false)}>No pets</Choice>
            </div>
          </Field></>}
          <Field label="Amenities" optional>
            <div className="choices">
              {Object.entries(AMENITIES).map(([k, v]) => (
                <Choice key={k} on={l.amenities.includes(k)} onClick={() => set("amenities", toggle(l.amenities, k))}>{v}</Choice>
              ))}
            </div>
          </Field>
          {sale || stay ? null : (
            <div className="stay-also stack">
              <label className="check">
                <input type="checkbox" checked={l.stays} onChange={(e) => set("stays", e.target.checked)} />
                <span><b>Also host short stays</b> while it&apos;s empty, by the hour, night or month</span>
              </label>
              {l.stays ? <>{stayPrices}{stayRules}</> : null}
            </div>
          )}
        </div>
      )}

      {step === 5 && (
        <div className="stack">
          <div className="card card-pad stack">
            <Field label="Title" hint="Short and clear. Renters see this first.">
              <input className="input" maxLength={80} placeholder={titleSuggestion} value={l.title} onChange={(e) => set("title", e.target.value)} />
              {!l.title ? (
                <div className="quick"><button type="button" onClick={() => set("title", titleSuggestion)}>Use “{titleSuggestion}”</button></div>
              ) : null}
            </Field>
            <Field label="Description" hint="What makes your home nice to live in? Water, light, neighbours, shops nearby. Please don't add phone numbers.">
              <textarea className="input" maxLength={1200} value={l.description ?? ""} onChange={(e) => set("description", e.target.value)} placeholder="e.g. Bright corner flat with cross ventilation, Cauvery water, a quiet lane and a kirana shop downstairs." />
              <div className="amount-hint">{(l.description ?? "").length} / 1200</div>
            </Field>
          </div>

          {admin ? (
            <div className="banner banner-info">Changes save as you go. The owner gets an update listing what our team changed.</div>
          ) : <div className="card card-pad stack">
            <h2 style={{ fontSize: "1.1rem", margin: 0 }}>Ready to publish?</h2>
            {missing.length ? (
              <div className="banner banner-warn">
                <div>
                  <b>Still needed:</b> {missing.join(", ")}.
                  <div className="small" style={{ marginTop: 4 }}>Tap a step above to fill it in.</div>
                </div>
              </div>
            ) : (
              <div className="banner banner-ok">Everything's filled in. Your home goes live the moment you publish; our team looks it over afterwards.</div>
            )}
            <p className="small muted" style={{ margin: 0 }}>
              It goes live without a tour. Shoot the tour next to get the <b>Verified tour</b> badge and more enquiries.
            </p>
          </div>}
        </div>
      )}

      <div className="form-bar">
        <div className="inner">
          {step > 1 ? <button type="button" className="btn btn-ghost" onClick={() => goTo(step - 1)}>Back</button> : null}
          {step < 5 ? (
            <button type="button" className="btn btn-primary" onClick={() => goTo(step + 1)}>Next: {steps[step]}</button>
          ) : isDraft && !admin ? (
            <button type="button" className="btn btn-primary" onClick={submit} disabled={submitting || missing.some((m) => m !== "title")}>
              {submitting ? "Publishing…" : l.status === "rejected" ? "Publish again" : "Publish my home"}
            </button>
          ) : (
            <Link href={back} className="btn btn-primary" onClick={() => void flush()}>Done</Link>
          )}
        </div>
      </div>
    </div>
  );
}

// A form field. With htmlFor, the title is a real <label> for that input (screen readers read it out);
// without it (groups of choice buttons) it stays a plain heading.
function Field({ label, hint, optional, htmlFor, children }: { label: string; hint?: string; optional?: boolean; htmlFor?: string; children: React.ReactNode }) {
  const Title = htmlFor ? "label" : "span";
  return (
    <div className="field">
      <Title htmlFor={htmlFor}>
        {label} {optional ? <small className="muted" style={{ fontWeight: 400 }}>(optional)</small> : null}
      </Title>
      {children}
      {hint ? <div className="help">{hint}</div> : null}
    </div>
  );
}

function Choice({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" className="choice" aria-pressed={on} onClick={onClick}>
      {children}
    </button>
  );
}

// A rupee box that shows the amount in words underneath ("₹1.5 lakh").
function MoneyInput({ value, onChange, placeholder }: { value: number | null; onChange: (v: number | null) => void; placeholder: string }) {
  return (
    <>
      <div className="input-prefix">
        <b>₹</b>
        <input className="input" inputMode="numeric" placeholder={placeholder} value={value ? value.toLocaleString("en-IN") : value === 0 ? "0" : ""} onChange={(e) => onChange(digits(e.target.value))} />
      </div>
      <div className="amount-hint">{value ? inWords(value) : ""}</div>
    </>
  );
}

function inWords(n: number): string {
  if (n >= 1_00_00_000) return `₹${+(n / 1_00_00_000).toFixed(2)} crore`;
  if (n >= 1_00_000) return `₹${+(n / 1_00_000).toFixed(2)} lakh`;
  if (n >= 1000) return `₹${+(n / 1000).toFixed(1)} thousand`;
  return "";
}

function toggle(list: string[], key: string): string[] {
  return list.includes(key) ? list.filter((x) => x !== key) : [...list, key];
}

function suggestTitle(l: FormListing, localityName?: string): string {
  const kind = l.property_type === "independent_house" ? "house" : l.property_type === "villa" ? "villa" : l.property_type === "builder_floor" ? "builder floor" : "flat";
  const furnish = l.furnishing === "full" ? "Furnished " : l.furnishing === "semi" ? "Semi-furnished " : "";
  const size = l.bhk === 0 ? "1 RK" : `${l.bhk} BHK`;
  return `${furnish}${size} ${kind}${localityName ? ` in ${localityName}` : ""}`;
}
