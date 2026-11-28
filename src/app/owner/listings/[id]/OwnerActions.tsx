"use client";
import { celebrate } from "@/lib/client/celebrate";
import { useState } from "react";

type Move = { to: string; label: string };

// Buttons for the owner's next steps (pause, resume, mark rented, relist).
// "Mark as rented" asks to confirm; "Relist" asks for the new move-in date. No browser pop-ups.
export function OwnerActions({ id, moves, today }: { id: number; moves: Move[]; today: string }) {
  const [confirming, setConfirming] = useState<Move | null>(null);
  const [date, setDate] = useState(today);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (!moves.length) return <p className="muted small" style={{ margin: 0 }}>Nothing to do right now.</p>;

  async function go(move: Move) {
    setError("");
    setBusy(true);
    const res = await fetch(`/api/owner/listings/${id}/status`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ to: move.to, availableFrom: move.label === "Relist" ? date : undefined }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.error || "Couldn't update. Please try again.");
      setBusy(false);
      return;
    }
    // Sending a home for review is a big step: a moment of confetti before the page shows its new status (Part 26).
    if (move.to === "pending_review" || move.label.startsWith("Publish")) {
      celebrate(document.activeElement);
      window.setTimeout(() => { window.location.reload(); }, 1200);
      return;
    }
    window.location.reload();
  }

  if (confirming) {
    const relist = confirming.label === "Relist";
    return (
      <div className="stack">
        {relist ? (
          <label className="field">
            <span>When is the home free again?</span>
            <input className="input" type="date" min={today} value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
        ) : (
          <p style={{ margin: 0 }}>
            <b>Mark this home as rented?</b> It will be hidden from renters. You can relist it later.
          </p>
        )}
        {error ? <p className="error-text" role="alert">{error}</p> : null}
        <div className="row">
          <button className="btn btn-primary" onClick={() => go(confirming)} disabled={busy}>
            {busy ? "Saving…" : relist ? "Relist now" : "Yes, it's rented"}
          </button>
          <button className="btn btn-ghost" onClick={() => setConfirming(null)} disabled={busy}>Cancel</button>
        </div>
      </div>
    );
  }

  return (
    <div className="stack">
      <div className="row">
        {moves.map((m) => (
          <button
            key={m.to + m.label}
            className={m.to === "live" ? "btn btn-primary" : "btn btn-secondary"}
            disabled={busy}
            onClick={() => (m.to === "rented" || m.label === "Relist" ? setConfirming(m) : go(m))}
          >
            {m.label}
          </button>
        ))}
      </div>
      {error ? <p className="error-text" role="alert">{error}</p> : null}
    </div>
  );
}
