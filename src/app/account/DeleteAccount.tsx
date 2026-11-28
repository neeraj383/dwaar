"use client";
import { useState } from "react";

// Self-serve account deletion (DPDP). Typing DELETE starts a 7-day grace period; logging in again cancels it.
export function DeleteAccount({ isOwner }: { isOwner: boolean }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<string | null>(null);

  async function send() {
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/me/delete", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ confirm: text }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error ?? "That didn't work. Please try again.");
      setDone(new Date(d.erasesOn).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" }));
    } catch (e) {
      setError(e instanceof Error && e.message !== "Failed to fetch" ? e.message : "You seem to be offline. Try again.");
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div className="banner banner-info" role="status" style={{ display: "block" }}>
        <b>Your account will be deleted on {done}.</b>
        <div className="small">You&apos;ve been logged out. Changed your mind? Just log in again before then.</div>
        <a href="/" className="small">Go to the home page</a>
      </div>
    );
  }
  if (!open) return <button className="btn btn-danger btn-sm" onClick={() => setOpen(true)}>Delete my account</button>;
  return (
    <div className="stack" style={{ gap: 8 }}>
      <p className="small" style={{ margin: 0 }}><b>What happens:</b></p>
      <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
        <li>You&apos;re logged out now{isOwner ? " and your homes are taken off the site" : ""}. Upcoming visits are cancelled.</li>
        <li>After 7 days we erase your name, number, saved homes and notes{isOwner ? ", photos and tours" : ""}.</li>
        <li>Messages you sent stay with the other person, shown as “Deleted user”.</li>
        <li>Log in within 7 days to cancel.</li>
      </ul>
      <label className="field">
        <span>Type DELETE to confirm</span>
        <input className="input" value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" autoCapitalize="characters" />
      </label>
      {error ? <p className="error-text" role="alert" style={{ margin: 0 }}>{error}</p> : null}
      <div className="row">
        <button className="btn btn-danger btn-sm" disabled={busy || text.trim().toUpperCase() !== "DELETE"} onClick={send}>{busy ? "Deleting…" : "Delete my account"}</button>
        <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => { setOpen(false); setText(""); }}>Keep my account</button>
      </div>
    </div>
  );
}
