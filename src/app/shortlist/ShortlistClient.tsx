"use client";
import Link from "next/link";
import { useState } from "react";
import type { SavedHome } from "@/lib/shortlist";
import { HomeArt } from "@/components/HomeArt";
import { ShieldCheck } from "@/components/Icons";

const inr = (n: number) => "₹" + n.toLocaleString("en-IN");
const bhk = (n: number) => (n === 0 ? "1 RK" : `${n} BHK`);

// The saved homes: compare ticks, private notes, remove.
export function ShortlistClient({ homes: initial }: { homes: SavedHome[] }) {
  const [homes, setHomes] = useState(initial);
  const [picked, setPicked] = useState<number[]>([]);
  const [notes, setNotes] = useState<Record<number, string>>(Object.fromEntries(initial.map((h) => [h.id, h.note ?? ""])));
  const [savedNote, setSavedNote] = useState<number | null>(null);

  function pick(id: number) {
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length >= 3 ? p : [...p, id]));
  }
  async function remove(id: number) {
    const res = await fetch(`/api/shortlist/${id}`, { method: "DELETE" });
    if (res.ok) {
      setHomes((h) => h.filter((x) => x.id !== id));
      setPicked((p) => p.filter((x) => x !== id));
      window.dispatchEvent(new CustomEvent("shortlist-changed"));
    }
  }
  async function saveNote(id: number) {
    const res = await fetch(`/api/shortlist/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ note: notes[id] ?? "" }) });
    if (res.ok) {
      setSavedNote(id);
      setTimeout(() => setSavedNote((s) => (s === id ? null : s)), 1500);
    }
  }

  return (
    <div className="stack">
      <ul className="stack" style={{ listStyle: "none", margin: 0, padding: 0 }}>
        {homes.map((h) => {
          const live = h.status === "live";
          return (
            <li key={h.id} className="card shortlist-item" style={{ opacity: live ? 1 : 0.7 }}>
              <label className="shortlist-pick" title={live ? "Compare this home" : "No longer available"}>
                <input type="checkbox" checked={picked.includes(h.id)} disabled={!live || (picked.length >= 3 && !picked.includes(h.id))} onChange={() => pick(h.id)} aria-label={`Compare ${h.title}`} />
              </label>
              <Link href={`/listing/${h.id}`} className="shortlist-thumb" aria-hidden="true" tabIndex={-1}>
                {h.cover ? <img src={h.cover} alt="" /> : <HomeArt seed={h.id} bhk={h.bhk} type={h.property_type} />}
              </Link>
              <div className="shortlist-main">
                <Link href={`/listing/${h.id}`} className="listing-title" style={{ textDecoration: "none", color: "inherit" }}>{h.title}</Link>
                <div className="small muted">{bhk(h.bhk)} · {h.locality_name} · {inr(h.monthly)}/month</div>
                <div className="row" style={{ gap: 6 }}>
                  {!live ? <span className="chip chip-warn">No longer available</span> : null}
                  {h.verified_tour ? <span className="chip chip-verified"><ShieldCheck size={14} /> Verified tour</span> : null}
                </div>
                <label className="field" style={{ marginTop: 6 }}>
                  <span className="sr-only">Private note</span>
                  <input className="input" style={{ minHeight: 40, fontSize: "0.9rem" }} placeholder="Private note, e.g. ask about water supply" maxLength={500}
                    value={notes[h.id] ?? ""} onChange={(e) => setNotes({ ...notes, [h.id]: e.target.value })} onBlur={() => void saveNote(h.id)} />
                </label>
                {savedNote === h.id ? <span className="tiny" style={{ color: "var(--verified)" }}>Note saved</span> : null}
              </div>
              <button className="btn btn-ghost btn-sm" onClick={() => void remove(h.id)} aria-label={`Remove ${h.title} from shortlist`}>Remove</button>
            </li>
          );
        })}
      </ul>
      <div className="compare-bar">
        <span className="small">{picked.length ? `${picked.length} of 3 picked` : "Tick 2 or 3 homes to compare"}</span>
        <Link href={`/compare?ids=${picked.join(",")}`} className={`btn btn-primary ${picked.length < 2 ? "is-disabled" : ""}`}
          aria-disabled={picked.length < 2} onClick={(e) => picked.length < 2 && e.preventDefault()}>
          Compare{picked.length >= 2 ? ` ${picked.length}` : ""}
        </Link>
        {/* Part 28: the same picks, planned as one visit day */}
        <Link href={`/plan${picked.length ? `?ids=${picked.join(",")}` : ""}`} className="btn btn-ghost">Plan a visit day</Link>
      </div>
    </div>
  );
}
