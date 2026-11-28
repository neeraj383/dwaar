"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { StayCard } from "@/lib/stays";
import type { StayAction } from "@/lib/stays/rules";
import { Pin } from "./Icons";

const CHIP: Record<string, string> = {
  requested: "chip-warn", confirmed: "chip-verified", completed: "chip-brand", no_show: "chip-danger", cancelled: "", declined: "chip-danger",
};
const DECLINE_REASONS = ["Those dates don't work for me", "The home isn't free then", "It doesn't suit this group"];
const LABEL: Record<StayAction, string> = { confirm: "Confirm", decline: "Decline", cancel: "Cancel stay", complete: "Mark stayed", no_show: "Guest didn't come" };

type Props = { stay: StayCard & { guest_name?: string | null }; role: "guest" | "host" };

// One short stay (Part 30) with its status and the buttons this person can use now. The server decides what's allowed
// (lib/stays/rules.ts); this card only shows those actions.
export function StayTripCard({ stay: s, role }: Props) {
  const router = useRouter();
  const [mode, setMode] = useState<"" | "decline" | "cancel">("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function act(action: StayAction, why?: string) {
    setBusy(true);
    setError("");
    try {
      const r = await fetch(`/api/stays/${s.id}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action, reason: why }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error ?? "That didn't work. Please try again.");
      setMode("");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error && e.message !== "Failed to fetch" ? e.message : "You seem to be offline. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="card card-pad stack stay-trip">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <span className={`chip ${CHIP[s.status] ?? ""}`}>{s.statusLabel}</span>
        <b className="price">₹{s.total.toLocaleString("en-IN")}</b>
      </div>
      <div>
        <Link href={`/listing/${s.listing_id}`}><b>{s.title}</b></Link>
        <div className="small muted">{s.locality ?? ""}{role === "host" && s.guest_name ? ` · ${s.guest_name}` : ""} · {s.guests} {s.guests === 1 ? "guest" : "guests"}</div>
      </div>
      <p style={{ margin: 0 }}>{s.when}</p>
      {s.note ? <p className="small" style={{ margin: 0 }}>“{s.note}”</p> : null}
      {s.reason && (s.status === "declined" || s.status === "cancelled") ? <p className="small muted" style={{ margin: 0 }}>Reason: {s.reason}</p> : null}
      {s.address ? (
        <div className="address-box">
          <div className="row" style={{ gap: 6 }}><Pin size={16} /> <b>{s.address.address_line || "Use the directions link"}</b></div>
          {s.address.directions ? <a className="btn btn-secondary btn-sm" href={s.address.directions} target="_blank" rel="noopener noreferrer">Get directions</a> : null}
          <p className="tiny muted" style={{ margin: 0 }}>Pay ₹{s.total.toLocaleString("en-IN")} to the host at the home. Please keep the address private.</p>
        </div>
      ) : null}

      {mode === "decline" ? (
        <div className="stack">
          <div className="choices">{DECLINE_REASONS.map((r) => <button key={r} type="button" className="choice" aria-pressed={reason === r} onClick={() => setReason(r)}>{r}</button>)}</div>
          <label className="field"><span>Reason for the guest</span><input className="input" value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} /></label>
          <div className="row">
            <button type="button" className="btn btn-primary btn-sm" disabled={busy || reason.trim().length < 3} onClick={() => act("decline", reason)}>Send and decline</button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setMode("")}>Back</button>
          </div>
        </div>
      ) : mode === "cancel" ? (
        <div className="row">
          <span className="small">Cancel this stay?</span>
          <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => act("cancel")}>Yes, cancel it</button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setMode("")}>Keep it</button>
        </div>
      ) : (
        <div className="row">
          {s.actions.map((a) => (
            <button key={a} type="button" className={`btn btn-sm ${a === "confirm" || a === "complete" ? "btn-primary" : "btn-ghost"}`} disabled={busy}
              onClick={() => (a === "decline" ? setMode("decline") : a === "cancel" ? setMode("cancel") : act(a))}>{LABEL[a]}</button>
          ))}
          {s.conversation_id ? <Link href={`/inbox/${s.conversation_id}`} className="btn btn-ghost btn-sm">{role === "guest" ? "Chat with the host" : "Chat with the guest"}</Link> : null}
        </div>
      )}
      {error ? <p className="small" role="alert" style={{ color: "var(--danger)", margin: 0 }}>{error}</p> : null}
    </article>
  );
}
