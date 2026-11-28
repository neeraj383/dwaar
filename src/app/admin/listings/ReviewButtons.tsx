"use client";
import { useState } from "react";

const QUICK_NOTES = [
  "Please add a clearer description of the home.",
  "The rent or deposit looks wrong. Please check it.",
  "The map pin doesn't match the locality. Please move it onto the building.",
  "Please remove phone numbers or links from the description.",
];

// Approve, or send back with a note (written in the page, no browser pop-up).
export function ReviewButtons({ id }: { id: number }) {
  const [mode, setMode] = useState<"idle" | "reject">("idle");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function send(action: "approve" | "reject") {
    setError("");
    setBusy(true);
    const res = await fetch(`/api/admin/listings/${id}/review`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action, note }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.error || "Couldn't save. Please try again.");
      setBusy(false);
      return;
    }
    window.location.reload();
  }

  if (mode === "reject") {
    return (
      <div className="stack">
        <label className="field">
          <span>What should the owner change?</span>
          <textarea className="input" style={{ minHeight: 90 }} value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
        </label>
        <div className="quick">
          {QUICK_NOTES.map((n) => <button key={n} type="button" onClick={() => setNote(n)}>{n}</button>)}
        </div>
        {error ? <p className="error-text" role="alert">{error}</p> : null}
        <div className="row">
          <button className="btn btn-danger" onClick={() => send("reject")} disabled={busy}>{busy ? "Sending…" : "Send back to owner"}</button>
          <button className="btn btn-ghost" onClick={() => setMode("idle")} disabled={busy}>Cancel</button>
        </div>
      </div>
    );
  }
  return (
    <div className="stack">
      <div className="row">
        <button className="btn btn-primary" onClick={() => send("approve")} disabled={busy}>{busy ? "Approving…" : "Approve and publish"}</button>
        <button className="btn btn-ghost" onClick={() => setMode("reject")} disabled={busy}>Send back for changes</button>
      </div>
      {error ? <p className="error-text" role="alert">{error}</p> : null}
    </div>
  );
}
