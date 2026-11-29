"use client";
import { useEffect, useState } from "react";
import { dayLabel, timeIN } from "@/lib/time";

type Day = { date: string; slots: string[] };
type Props = { listingId: number; visitId?: number; value: string | null; onChange: (iso: string | null) => void; ownerHint?: boolean; onNoSlots?: () => void; loadingLabel?: string };

// Pick a day, then a 30-minute slot, from the owner's open visit times (loaded from the server).
export function SlotPicker({ listingId, visitId, value, onChange, ownerHint, onNoSlots, loadingLabel = "Loading open times…" }: Props) {
  const [days, setDays] = useState<Day[] | null>(null);
  const [hasTimes, setHasTimes] = useState(true);
  const [day, setDay] = useState<string | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    fetch(`/api/listings/${listingId}/slots${visitId ? `?visit=${visitId}` : ""}`)
      .then(async (r) => {
        const d = await r.json();
        if (!live) return;
        if (!r.ok) return setError(d.error ?? "Couldn't load visit times. Please try again.");
        setDays(d.days);
        setHasTimes(d.hasTimes);
        setDay(d.days[0]?.date ?? null);
        if (!d.days.length) onNoSlots?.();
      })
      .catch(() => live && setError("You seem to be offline. Check your connection and try again."));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listingId, visitId]);

  if (error) return <p className="error-text">{error}</p>;
  if (!days) return <p className="muted small" aria-live="polite">{loadingLabel}</p>;
  if (!days.length) {
    return (
      <div className="banner banner-info">
        {ownerHint
          ? "No open times in the next 2 weeks. Add more on your Visit times page."
          : hasTimes
            ? "Every slot in the next 2 weeks is taken. Send the owner a message to ask for another time."
            : "The owner hasn't set visit times yet. Send them a message to ask when you can come."}
      </div>
    );
  }
  const current = days.find((d) => d.date === day) ?? days[0];
  return (
    <div className="stack" style={{ gap: 10 }}>
      <div className="day-strip" role="group" aria-label="Day">
        {days.map((d) => (
          <button key={d.date} type="button" className="choice day-choice" aria-pressed={d.date === current.date}
            onClick={() => { setDay(d.date); if (value && !d.slots.includes(value)) onChange(null); }}>
            <b>{dayLabel(d.date)}</b>
            <small>{d.slots.length} {d.slots.length === 1 ? "slot" : "slots"}</small>
          </button>
        ))}
      </div>
      <div className="slot-grid" role="group" aria-label={`Times on ${dayLabel(current.date)}`}>
        {current.slots.map((s) => (
          <button key={s} type="button" className="choice" aria-pressed={value === s} onClick={() => onChange(value === s ? null : s)}>
            {timeIN(s)}
          </button>
        ))}
      </div>
    </div>
  );
}
