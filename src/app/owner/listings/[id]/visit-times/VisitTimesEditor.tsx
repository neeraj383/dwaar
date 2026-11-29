"use client";
import { useState } from "react";
import type { AvailabilityInput } from "@/lib/availability";
import { dayLabel, timeIN } from "@/lib/time";
import { Close } from "@/components/Icons";

type Day = { date: string; slots: string[] };
type Props = { listingId: number; initial: AvailabilityInput; initialDays: Day[]; today: string; lastDate: string };

const WEEKDAYS = [1, 2, 3, 4, 5, 6, 0]; // Monday first
const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const TIMES: string[] = [];
for (let h = 6; h <= 22; h++) for (const m of ["00", "30"]) if (!(h === 22 && m === "30")) TIMES.push(`${String(h).padStart(2, "0")}:${m}`);
const label = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return `${((h + 11) % 12) + 1}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "am" : "pm"}`;
};

const PRESETS: { name: string; days: number[]; start: string; end: string }[] = [
  { name: "Weekday evenings, 6 to 8 pm", days: [1, 2, 3, 4, 5], start: "18:00", end: "20:00" },
  { name: "Weekend mornings, 10 am to 1 pm", days: [6, 0], start: "10:00", end: "13:00" },
  { name: "Weekend evenings, 4 to 7 pm", days: [6, 0], start: "16:00", end: "19:00" },
];

function TimeSelect({ value, onChange, name }: { value: string; onChange: (v: string) => void; name: string }) {
  return (
    <select className="select time-select" aria-label={name} value={value} onChange={(e) => onChange(e.target.value)}>
      {TIMES.map((t) => <option key={t} value={t}>{label(t)}</option>)}
    </select>
  );
}

// The owner's weekly visit times, plus one-off extra and blocked dates, with a live preview of the slots renters see.
export function VisitTimesEditor({ listingId, initial, initialDays, today, lastDate }: Props) {
  const [weekly, setWeekly] = useState(initial.weekly);
  const [extra, setExtra] = useState(initial.extra);
  const [blocked, setBlocked] = useState(initial.blocked.map((b) => ({ date: b.date, start: b.start ?? "06:00", end: b.end ?? "22:00" })));
  const [days, setDays] = useState(initialDays);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [dirty, setDirty] = useState(false);
  const touch = () => { setDirty(true); setMsg(null); };

  function addPreset(p: (typeof PRESETS)[number]) {
    const add = p.days.filter((d) => !weekly.some((w) => w.weekday === d && w.start === p.start && w.end === p.end)).map((d) => ({ weekday: d, start: p.start, end: p.end }));
    setWeekly([...weekly, ...add]);
    touch();
  }

  async function save() {
    setBusy(true);
    setMsg(null);
    try {
      const r = await fetch(`/api/owner/listings/${listingId}/availability`, {
        method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ weekly, extra, blocked }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error ?? "Couldn't save. Please try again.");
      setDays(d.days);
      setDirty(false);
      const n = d.days.reduce((s: number, x: Day) => s + x.slots.length, 0);
      setMsg({ ok: true, text: n ? `Saved. Renters can now pick from ${n} slots in the next 2 weeks.` : "Saved. You have no open slots, so renters will message you instead." });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error && e.message !== "Failed to fetch" ? e.message : "You seem to be offline. Try again when you're connected." });
    } finally {
      setBusy(false);
    }
  }

  const total = days.reduce((s, d) => s + d.slots.length, 0);

  return (
    <div className="stack">
      <div className="card card-pad stack">
        <h2 style={{ fontSize: "1.1rem", margin: 0 }}>Every week</h2>
        <div className="choices">
          {PRESETS.map((p) => <button key={p.name} type="button" className="choice" onClick={() => addPreset(p)}>+ {p.name}</button>)}
        </div>
        <ul className="week-list">
          {WEEKDAYS.map((wd) => {
            const rows = weekly.map((w, i) => ({ ...w, i })).filter((w) => w.weekday === wd);
            return (
              <li key={wd}>
                <b className="week-day">{DAY_NAMES[wd]}</b>
                <div className="stack" style={{ gap: 6, flex: 1, minWidth: 0 }}>
                  {rows.length === 0 ? <span className="small muted">No visits</span> : null}
                  {rows.map((w) => (
                    <div key={w.i} className="time-row">
                      <TimeSelect name={`${DAY_NAMES[wd]} from`} value={w.start} onChange={(v) => { setWeekly(weekly.map((x, j) => (j === w.i ? { ...x, start: v } : x))); touch(); }} />
                      <span className="small muted">to</span>
                      <TimeSelect name={`${DAY_NAMES[wd]} until`} value={w.end} onChange={(v) => { setWeekly(weekly.map((x, j) => (j === w.i ? { ...x, end: v } : x))); touch(); }} />
                      <button type="button" className="btn btn-ghost btn-sm" aria-label={`Remove ${DAY_NAMES[wd]} ${label(w.start)} to ${label(w.end)}`} onClick={() => { setWeekly(weekly.filter((_, j) => j !== w.i)); touch(); }}><Close size={16} /></button>
                    </div>
                  ))}
                  <button type="button" className="linklike small" style={{ alignSelf: "flex-start" }} onClick={() => { setWeekly([...weekly, { weekday: wd, start: "18:00", end: "20:00" }]); touch(); }}>+ Add a time</button>
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="card card-pad stack">
        <h2 style={{ fontSize: "1.1rem", margin: 0 }}>Extra dates</h2>
        <p className="small muted" style={{ margin: 0 }}>Free on a day you normally aren&apos;t? Add it here.</p>
        {extra.map((x, i) => (
          <div key={i} className="time-row dated">
            <input type="date" className="input date-input" aria-label="Extra date" min={today} max={lastDate} value={x.date} onChange={(e) => { setExtra(extra.map((y, j) => (j === i ? { ...y, date: e.target.value } : y))); touch(); }} />
            <TimeSelect name="from" value={x.start} onChange={(v) => { setExtra(extra.map((y, j) => (j === i ? { ...y, start: v } : y))); touch(); }} />
            <TimeSelect name="until" value={x.end} onChange={(v) => { setExtra(extra.map((y, j) => (j === i ? { ...y, end: v } : y))); touch(); }} />
            <button type="button" className="btn btn-ghost btn-sm" aria-label="Remove extra date" onClick={() => { setExtra(extra.filter((_, j) => j !== i)); touch(); }}><Close size={16} /></button>
          </div>
        ))}
        <button type="button" className="btn btn-ghost btn-sm" style={{ alignSelf: "flex-start" }} onClick={() => { setExtra([...extra, { date: today, start: "10:00", end: "12:00" }]); touch(); }}>+ Add an extra date</button>
      </div>

      <div className="card card-pad stack">
        <h2 style={{ fontSize: "1.1rem", margin: 0 }}>Days you&apos;re away</h2>
        <p className="small muted" style={{ margin: 0 }}>Travelling or busy? Block a date and no one can book it. Visits already booked stay; change those from Leads.</p>
        {blocked.map((b, i) => (
          <div key={i} className="time-row">
            <input type="date" className="input date-input" aria-label="Blocked date" min={today} max={lastDate} value={b.date} onChange={(e) => { setBlocked(blocked.map((y, j) => (j === i ? { ...y, date: e.target.value } : y))); touch(); }} />
            <span className="small muted">Whole day</span>
            <button type="button" className="btn btn-ghost btn-sm" aria-label="Remove blocked date" onClick={() => { setBlocked(blocked.filter((_, j) => j !== i)); touch(); }}><Close size={16} /></button>
          </div>
        ))}
        <button type="button" className="btn btn-ghost btn-sm" style={{ alignSelf: "flex-start" }} onClick={() => { setBlocked([...blocked, { date: today, start: "06:00", end: "22:00" }]); touch(); }}>+ Block a date</button>
      </div>

      <div className="card card-pad stack">
        <h2 style={{ fontSize: "1.1rem", margin: 0 }}>What renters see</h2>
        {dirty ? <p className="small muted" style={{ margin: 0 }}>Save to update the preview.</p> : null}
        {total ? (
          <>
            <p className="small" style={{ margin: 0 }}>{total} slots of 30 minutes in the next 2 weeks.</p>
            <ul className="preview-days">
              {days.slice(0, 5).map((d) => (
                <li key={d.date}><b>{dayLabel(d.date)}</b> <span className="muted">{timeIN(d.slots[0])} to {timeIN(new Date(new Date(d.slots.at(-1)!).getTime() + 30 * 60000).toISOString())} · {d.slots.length} slots</span></li>
              ))}
            </ul>
          </>
        ) : (
          <p className="small muted" style={{ margin: 0 }}>No open slots yet. Renters can still message you to ask.</p>
        )}
      </div>

      {msg ? <div className={`banner ${msg.ok ? "banner-ok" : "banner-warn"}`} role="status">{msg.text}</div> : null}
      <div className="form-bar">
        <button className="btn btn-primary btn-block" disabled={busy || !dirty} onClick={save}>{busy ? "Saving…" : dirty ? "Save visit times" : "Saved"}</button>
      </div>
    </div>
  );
}
