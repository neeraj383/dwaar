"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { quote, unitLabel, LIMITS, type StayUnit } from "@/lib/stays/pricing";
import { celebrate } from "@/lib/client/celebrate";

type Props = {
  listingId: number; units: StayUnit[]; prices: { price_hour: number | null; price_night: number | null; price_month: number | null; min_hours: number };
  maxGuests: number; checkin: string; loggedIn: boolean; needsName: boolean; today: string;
};

const IST = "+05:30";
const addDays = (date: string, n: number) => { const d = new Date(`${date}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

// Pick how (hour, night, month), when and how long, see the total, and ask the host (Part 30). The server checks and
// prices it again; the host confirms; the guest pays at the home.
export default function StayBooker({ listingId, units, prices, maxGuests, checkin, loggedIn, needsName, today }: Props) {
  const [unit, setUnit] = useState<StayUnit>(units.includes("night") ? "night" : units[0]);
  const [date, setDate] = useState(addDays(today, 1));
  const [time, setTime] = useState(unit === "hour" ? "10:00" : checkin);
  const [count, setCount] = useState(unit === "hour" ? Math.max(3, prices.min_hours) : 1);
  const [guests, setGuests] = useState(1);
  const [note, setNote] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ conversationId: number; total: number } | null>(null);
  const [msg, setMsg] = useState("");

  const startIso = new Date(`${date}T${unit === "hour" ? time : checkin}:00${IST}`).toISOString();
  const endIso = useMemo(() => {
    const ms = unit === "hour" ? count * 3_600_000 : unit === "night" ? count * 86_400_000 : count * 30 * 86_400_000;
    return new Date(Date.parse(startIso) + ms).toISOString();
  }, [startIso, unit, count]);
  const q = quote(prices, unit, startIso, endIso);

  function pick(u: StayUnit) {
    setUnit(u);
    setCount(u === "hour" ? Math.max(3, prices.min_hours) : 1);
    setMsg("");
  }

  async function send(e: React.MouseEvent<HTMLButtonElement>) {
    const btn = e.currentTarget;
    setBusy(true);
    setMsg("");
    try {
      const r = await fetch("/api/stays", { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ listingId, unit, startAt: startIso, endAt: endIso, guests, note, name: needsName ? name : undefined }) });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.error ?? "That didn't work. Please try again.");
      setDone({ conversationId: data.conversationId, total: data.total });
      celebrate(btn);
    } catch (err) {
      setMsg(err instanceof Error && err.message !== "Failed to fetch" ? err.message : "You seem to be offline. Try again.");
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div className="stack" role="status">
        <b>Request sent! The host will confirm or decline.</b>
        <p className="small muted" style={{ margin: 0 }}>You pay ₹{done.total.toLocaleString("en-IN")} at the home, not in the app. Never pay in advance to anyone.</p>
        <div className="row"><Link href="/trips" className="btn btn-primary btn-sm">My trips</Link><Link href={`/inbox/${done.conversationId}`} className="btn btn-ghost btn-sm">Chat with the host</Link></div>
      </div>
    );
  }
  if (!loggedIn) return <Link className="btn btn-primary btn-block" href={`/login?next=${encodeURIComponent(`/listing/${listingId}`)}`}>Log in to book a stay</Link>;

  return (
    <div className="stack stay-booker">
      {units.length > 1 ? (
        <div className="choices" role="group" aria-label="Stay by">
          {units.map((u) => <button key={u} type="button" className="choice" aria-pressed={unit === u} onClick={() => pick(u)}>{u === "hour" ? "Hours" : u === "night" ? "Nights" : "Months"}</button>)}
        </div>
      ) : null}
      <div className="grid-2">
        <label className="field"><span>{unit === "hour" ? "Day" : "Check in"}</span>
          <input className="input" type="date" min={today} value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        {unit === "hour" ? (
          <label className="field"><span>From</span>
            <select className="select" value={time} onChange={(e) => setTime(e.target.value)}>
              {Array.from({ length: 33 }, (_, i) => `${String(6 + Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`).map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </label>
        ) : <p className="small muted" style={{ alignSelf: "end", margin: 0 }}>Check-in {checkin}</p>}
      </div>
      <div className="grid-2">
        <label className="field"><span>{unit === "hour" ? "Hours" : unit === "night" ? "Nights" : "Months"}</span>
          <select className="select" value={count} onChange={(e) => setCount(Number(e.target.value))}>
            {Array.from({ length: LIMITS[unit][1] }, (_, i) => i + 1).filter((n) => unit !== "hour" || n >= prices.min_hours).map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
        <label className="field"><span>Guests</span>
          <select className="select" value={guests} onChange={(e) => setGuests(Number(e.target.value))}>
            {Array.from({ length: maxGuests }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
      </div>
      {needsName ? <label className="field"><span>Your name (the host sees it)</span><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></label> : null}
      <label className="field"><span>Note for the host <small className="muted">(optional)</small></span>
        <input className="input" value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Arriving after darshan" />
      </label>
      {typeof q === "string" ? <p className="small" style={{ color: "var(--danger)", margin: 0 }}>{q}</p> : (
        <dl className="bill">
          <div><dt>₹{q.rate.toLocaleString("en-IN")} × {unitLabel(q.unit, q.count)}</dt><dd>₹{q.total.toLocaleString("en-IN")}</dd></div>
          <div className="bill-total"><dt>Pay at the home</dt><dd>₹{q.total.toLocaleString("en-IN")}</dd></div>
        </dl>
      )}
      {msg ? <p className="small" role="alert" style={{ color: "var(--danger)", margin: 0 }}>{msg}</p> : null}
      <button type="button" className="btn btn-primary btn-block" disabled={busy || typeof q === "string" || (needsName && name.trim().length < 2)} onClick={send}>
        {busy ? "Sending…" : "Request to book"}
      </button>
      <p className="tiny muted" style={{ margin: 0 }}>The host confirms first. No payment in the app.</p>
    </div>
  );
}
