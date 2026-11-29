"use client";
import Link from "next/link";
import { useRef, useState } from "react";

type Props =
  | { kind: "home"; listingId: number; loggedIn: boolean; reasons: Record<string, string>; label?: string }
  | { kind: "person"; conversationId: number; name: string; loggedIn: true; reasons: Record<string, string> };

// "Report this home" (listing page) or "Report <name>" (chat). Opens a small sheet with reasons.
export function ReportButton(props: Props) {
  const sheet = useRef<HTMLDialogElement>(null);
  const [reason, setReason] = useState("");
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const label = props.kind === "home" ? props.label ?? "Report this home" : `Report ${props.name}`;

  if (!props.loggedIn) {
    return <Link href={`/login?next=${encodeURIComponent(`/listing/${props.listingId}`)}`} className="linklike small">{label}</Link>;
  }

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!reason) return setError("Pick a reason.");
    setBusy(true);
    setError("");
    try {
      const target = props.kind === "home" ? { listingId: props.listingId } : { conversationId: props.conversationId };
      const r = await fetch("/api/reports", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...target, reason, details }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error ?? "Your report wasn't sent. Please try again.");
      setDone(true);
    } catch (err) {
      setError(err instanceof Error && err.message !== "Failed to fetch" ? err.message : "You seem to be offline. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" className="linklike small" onClick={() => { setDone(false); setError(""); sheet.current?.showModal(); }}>{label}</button>
      <dialog ref={sheet} className="filter-sheet" aria-label={label}>
        {done ? (
          <div className="stack">
            <h2 style={{ fontSize: "1.2rem", margin: 0 }}>Thanks for telling us</h2>
            <p className="muted" style={{ margin: 0 }}>Our team will check it. We don&apos;t tell the {props.kind === "home" ? "owner" : "other person"} who reported.</p>
            <button className="btn btn-primary btn-block" onClick={() => sheet.current?.close()}>Done</button>
          </div>
        ) : (
          <form className="stack" onSubmit={send}>
            <div className="row" style={{ justifyContent: "space-between" }}>
              <h2 style={{ fontSize: "1.2rem", margin: 0 }}>{label}</h2>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => sheet.current?.close()}>Close</button>
            </div>
            <fieldset className="fs">
              <legend>What&apos;s wrong?</legend>
              <div className="choices">
                {Object.entries(props.reasons).map(([k, v]) => (
                  <button key={k} type="button" className="choice" aria-pressed={reason === k} onClick={() => setReason(k)}>{v}</button>
                ))}
              </div>
            </fieldset>
            <label className="field">
              <span>Tell us more {reason === "other" ? "" : <small className="muted">(optional)</small>}</span>
              <textarea className="input" style={{ minHeight: 80 }} value={details} maxLength={500} onChange={(e) => setDetails(e.target.value)} />
            </label>
            {error ? <p className="error-text" role="alert" style={{ margin: 0 }}>{error}</p> : null}
            <div className="filter-actions">
              <button className="btn btn-danger btn-block" disabled={busy || !reason}>{busy ? "Sending…" : "Send report"}</button>
            </div>
            <p className="tiny muted" style={{ margin: 0 }}>If someone asked you for money, don&apos;t pay. Reports are private.</p>
          </form>
        )}
      </dialog>
    </>
  );
}
