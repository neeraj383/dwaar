"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { BHK_CHOICES, ESSENTIALS, FACINGS, RADII, SORTS, STAY_UNIT_CHOICES, WITHIN_MINUTES, activeCount, toQuery, type Filters, type Sort } from "@/lib/searchFilters";
import { HUBS } from "@/lib/commute";
import { CITIES } from "@/lib/places";
import { STAY_TAGS } from "@/lib/listing";
import { Close } from "@/components/Icons";

// msgs (Part 33): the sheet's words in the visitor's language, from the server (no dictionary in the browser).
type Props = { filters: Filters; suggestions: string[]; view: "list" | "map"; hasPlace: boolean; msgs?: Record<string, string> };
const fillIn = (s: string, v?: Record<string, string | number>) => (v ? Object.entries(v).reduce((a, [k, x]) => a.split(`{${k}}`).join(String(x)), s) : s);

const withView = (qs: string, view: string) => (view === "map" ? (qs ? `${qs}&view=map` : "?view=map") : qs);

// Search box, filter sheet, sort and list/map switch. Every change becomes the page URL (easy to share).
export function SearchControls({ filters, suggestions, view, hasPlace, msgs = {} }: Props) {
  const m = (k: string, fallback: string, v?: Record<string, string | number>) => fillIn(msgs[k] ?? fallback, v);
  const router = useRouter();
  const [q, setQ] = useState(filters.q || "");
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(filters);
  const sheet = useRef<HTMLDialogElement>(null);

  useEffect(() => { setDraft(filters); setQ(filters.q); }, [filters]);
  useEffect(() => {
    const d = sheet.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const go = (f: Partial<Filters>, v = view) => router.push(`/rent${withView(toQuery({ ...filters, page: 1, ...f }), v)}`);
  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const n = activeCount(filters);

  return (
    <div className="search-controls">
      <form className="searchbar" role="search" onSubmit={(e) => { e.preventDefault(); go({ q, locality: "", sort: q && filters.sort === "recommended" ? "recommended" : filters.sort }); }}>
        <label className="sr-only" htmlFor="q">{m("flt.searchAria", "Search a locality or landmark")}</label>
        <input id="q" className="input" list="places" value={q} onChange={(e) => setQ(e.target.value)}
          placeholder={m("flt.placeholder", "Area, landmark or “2bhk”")} autoComplete="off" style={{ border: 0, minHeight: 48 }} />
        <datalist id="places">{suggestions.map((s) => <option key={s} value={s} />)}</datalist>
        <button className="btn btn-primary" type="submit">{m("flt.search", "Search")}</button>
      </form>

      <div className="row" style={{ marginTop: 10, gap: 8 }}>
        <button type="button" className={`btn btn-sm ${n ? "btn-secondary" : "btn-ghost"}`} onClick={() => setOpen(true)}>
          {m("flt.filters", "Filters")}{n ? ` (${n})` : ""}
        </button>
        <label className="sr-only" htmlFor="sort">{m("flt.sort", "Sort")}</label>
        <select id="sort" className="select sort-select" value={filters.sort} onChange={(e) => go({ sort: e.target.value as Sort })}>
          {Object.entries(SORTS).filter(([k]) => (k !== "distance" || hasPlace) && (k !== "commute" || !!filters.work)).map(([k, v]) => <option key={k} value={k}>{m(`sort.${k}`, v)}</option>)}
        </select>
        <div className="view-switch" role="group" aria-label={m("flt.showAs", "Show as")}>
          <button type="button" aria-pressed={view === "list"} onClick={() => go({ page: filters.page }, "list")}>{m("flt.list", "List")}</button>
          <button type="button" aria-pressed={view === "map"} onClick={() => go({ page: filters.page }, "map")}>{m("flt.map", "Map")}</button>
        </div>
      </div>

      <dialog ref={sheet} className="filter-sheet" onClose={() => setOpen(false)} aria-label={m("flt.filters", "Filters")}>
        <form method="dialog" className="stack" onSubmit={(e) => { e.preventDefault(); setOpen(false); go(draft); }}>
          <div className="row" style={{ justifyContent: "space-between" }}>
            <h2 style={{ margin: 0, fontSize: "1.2rem" }}>{m("flt.filters", "Filters")}</h2>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(false)} aria-label={m("flt.close", "Close filters")}><Close size={18} /></button>
          </div>

          <fieldset className="fs">
            <legend>{draft.deal === "sale" ? m("flt.price", "Price") : draft.deal === "stay" ? <>{m("flt.budget", "Budget")} <small className="muted">({m(draft.unit === "hour" ? "flt.byHour" : draft.unit === "month" ? "flt.byMonth" : "flt.byNight", STAY_UNIT_CHOICES[draft.unit])})</small></> : <>{m("flt.monthly", "Monthly budget")} <small className="muted">{m("flt.rentMaint", "(rent + maintenance)")}</small></>}</legend>
            <div className="grid-2">
              <label className="field"><span className="sr-only">{m("flt.minimum", "Minimum")}</span>
                <div className="input-prefix"><b>₹</b><input className="input" inputMode="numeric" placeholder={m("flt.min", "Min")} value={draft.min ?? ""} onChange={(e) => setDraft({ ...draft, min: Number(e.target.value.replace(/\D/g, "")) || null })} /></div>
              </label>
              <label className="field"><span className="sr-only">{m("flt.maximum", "Maximum")}</span>
                <div className="input-prefix"><b>₹</b><input className="input" inputMode="numeric" placeholder={m("flt.max", "Max")} value={draft.max ?? ""} onChange={(e) => setDraft({ ...draft, max: Number(e.target.value.replace(/\D/g, "")) || null })} /></div>
              </label>
            </div>
            <div className="quick">
              {[15000, 25000, 35000, 50000].map((amount) => <button key={amount} type="button" onClick={() => setDraft({ ...draft, min: null, max: amount })}>{m("flt.upToK", "Up to ₹{k}k", { k: amount / 1000 })}</button>)}
            </div>
          </fieldset>

          <fieldset className="fs">
            <legend>{m("flt.size", "Size")}</legend>
            <div className="choices">
              {BHK_CHOICES.map((c) => (
                <button key={c.value} type="button" className="choice" aria-pressed={draft.bhk.includes(Number(c.value))} onClick={() => setDraft({ ...draft, bhk: toggle(draft.bhk, Number(c.value)) })}>{c.label}</button>
              ))}
            </div>
          </fieldset>

          <fieldset className="fs">
            <legend>{m("flt.furnishing", "Furnishing")}</legend>
            <div className="choices">
              {[["unfurnished", m("flt.unfurnished", "Unfurnished")], ["semi", m("flt.semi", "Semi-furnished")], ["full", m("flt.full", "Fully furnished")]].map(([k, v]) => (
                <button key={k} type="button" className="choice" aria-pressed={draft.furnishing.includes(k)} onClick={() => setDraft({ ...draft, furnishing: toggle(draft.furnishing, k) })}>{v}</button>
              ))}
            </div>
          </fieldset>

          <fieldset className="fs">
            <legend>{m("flt.iam", "I am")}</legend>
            <div className="choices">
              {[["family", m("flt.family", "A family")], ["bachelor_men", m("flt.bachMan", "Bachelor (man)")], ["bachelor_women", m("flt.bachWoman", "Bachelor (woman)")], ["company", m("flt.company", "Company lease")]].map(([k, v]) => (
                <button key={k} type="button" className="choice" aria-pressed={draft.tenant === k} onClick={() => setDraft({ ...draft, tenant: draft.tenant === k ? null : k })}>{v}</button>
              ))}
            </div>
          </fieldset>

          <div className="grid-2">
            <label className="field"><span>{m("flt.moveBy", "Move in by")}</span>
              <input className="input" type="date" value={draft.moveBy ?? ""} onChange={(e) => setDraft({ ...draft, moveBy: e.target.value || null })} />
            </label>
            <label className="field"><span>{m("flt.parking", "Parking")}</span>
              <select className="select" value={draft.parking ?? ""} onChange={(e) => setDraft({ ...draft, parking: e.target.value || null })}>
                <option value="">{m("flt.any", "Any")}</option>
                <option value="car">{m("flt.car", "Car parking")}</option>
                <option value="bike">{m("flt.bike", "Bike parking")}</option>
              </select>
            </label>
          </div>

          <fieldset className="fs">
            <legend>{m("flt.tourPets", "Tour and pets")}</legend>
            <label className="check"><input type="checkbox" checked={draft.verified} onChange={(e) => setDraft({ ...draft, verified: e.target.checked })} /> <span>{m("flt.verified", "Verified tour only (shot in the app at the home)")}</span></label>
            <label className="check"><input type="checkbox" checked={draft.tour || draft.verified} disabled={draft.verified} onChange={(e) => setDraft({ ...draft, tour: e.target.checked })} /> <span>{m("flt.hasTour", "Has a walk-through tour")}</span></label>
            <label className="check"><input type="checkbox" checked={draft.pets} onChange={(e) => setDraft({ ...draft, pets: e.target.checked })} /> <span>{m("flt.pets", "Pets allowed")}</span></label>
          </fieldset>

          {draft.deal === "stay" ? (
            <fieldset className="fs">
              <legend>{m("flt.yourStay", "Your stay")}</legend>
              <div className="choices" role="group" aria-label={m("flt.pricedBy", "Priced by")}>
                {Object.entries(STAY_UNIT_CHOICES).map(([k, v]) => (
                  <button key={k} type="button" className="choice" aria-pressed={draft.unit === k} onClick={() => setDraft({ ...draft, unit: k as "hour" | "night" | "month" })}>{m(k === "hour" ? "flt.byHour" : k === "month" ? "flt.byMonth" : "flt.byNight", v)}</button>
                ))}
              </div>
              <label className="field" style={{ marginTop: 10 }}>
                <span className="small muted">{m("flt.cityTown", "City or pilgrimage town")}</span>
                <select className="select" value={CITIES.some((c) => c.slug === draft.locality) ? draft.locality : ""} onChange={(e) => setDraft({ ...draft, locality: e.target.value, q: "" })}>
                  <option value="">{m("flt.anywhere", "Anywhere in India")}</option>
                  {CITIES.filter((c) => c.slug !== "bengaluru").map((c) => <option key={c.slug} value={c.slug}>{c.name}, {c.state}{c.pilgrim ? " (pilgrimage)" : ""}</option>)}
                </select>
              </label>
              <label className="check" style={{ marginTop: 8 }}><input type="checkbox" checked={draft.pilgrim} onChange={(e) => setDraft({ ...draft, pilgrim: e.target.checked })} /> <span>{m("flt.worship", "Near a place of worship (within 15 km)")}</span></label>
              <div className="choices" style={{ marginTop: 8 }}>
                {Object.entries(STAY_TAGS).map(([k, v]) => (
                  <button key={k} type="button" className="choice" aria-pressed={draft.tags.includes(k)} onClick={() => setDraft({ ...draft, tags: toggle(draft.tags, k) })}>{v.split(" (")[0]}</button>
                ))}
              </div>
            </fieldset>
          ) : null}

          <fieldset className="fs">
            <legend>{m("flt.commute", "Your commute")} <small className="muted">{m("flt.rush", "(rush-hour estimate)")}</small></legend>
            <label className="field">
              <span className="small muted">{m("flt.everyDay", "Where do you go every day?")}</span>
              <select className="select" value={draft.work} onChange={(e) => { const work = e.target.value; setDraft({ ...draft, work, within: work ? draft.within : null }); }}>
                <option value="">{m("flt.notSet", "Not set")}</option>
                {HUBS.map((h) => <option key={h.slug} value={h.slug}>{h.name}</option>)}
              </select>
            </label>
            {draft.work ? (
              <div className="choices" role="group" aria-label={m("flt.commuteTime", "Commute time")} style={{ marginTop: 8 }}>
                {WITHIN_MINUTES.map((min) => <button key={min} type="button" className="choice" aria-pressed={draft.within === min} onClick={() => setDraft({ ...draft, within: draft.within === min ? null : min })}>{m("flt.withinMin", "Within {m} min", { m: min })}</button>)}
              </div>
            ) : null}
          </fieldset>

          <fieldset className="fs">
            <legend>{m("flt.essentials", "Bengaluru essentials")}</legend>
            <div className="choices">
              {Object.entries(ESSENTIALS).map(([k, v]) => (
                <button key={k} type="button" className="choice" aria-pressed={draft.ess.includes(k)} onClick={() => setDraft({ ...draft, ess: toggle(draft.ess, k) })}>{m(`ess.${k}`, v.label)}</button>
              ))}
            </div>
            <p className="small muted" style={{ margin: "10px 0 6px" }}>{m("flt.facing", "Main door faces (Vastu)")}</p>
            <div className="choices">
              {Object.entries(FACINGS).map(([k, v]) => (
                <button key={k} type="button" className="choice" aria-pressed={draft.facing.includes(k)} onClick={() => setDraft({ ...draft, facing: toggle(draft.facing, k) })}>{m(`face.${k}`, v)}</button>
              ))}
            </div>
          </fieldset>

          {hasPlace ? (
            <fieldset className="fs">
              <legend>{m("flt.distance", "Distance from the place you searched")}</legend>
              <div className="choices">
                {RADII.map((r) => <button key={r} type="button" className="choice" aria-pressed={draft.radius === r} onClick={() => setDraft({ ...draft, radius: r })}>{r} km</button>)}
              </div>
            </fieldset>
          ) : null}

          <div className="row filter-actions">
            <button type="button" className="btn btn-ghost" onClick={() => setDraft({ ...draft, min: null, max: null, bhk: [], furnishing: [], moveBy: null, tenant: null, pets: false, parking: null, tour: false, verified: false, ess: [], facing: [], work: "", within: null, tags: [], pilgrim: false, near: "" })}>{m("flt.clear", "Clear all")}</button>
            <button type="submit" className="btn btn-primary" style={{ flex: 1 }}>{m("flt.show", "Show homes")}</button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
