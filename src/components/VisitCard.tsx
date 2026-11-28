"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { VisitCardData } from "@/lib/visits";
import { VISIT_STATUS, type VisitAction } from "@/lib/visits/rules";
import { TENANT_PREFS } from "@/lib/listing";
import { SlotPicker } from "./SlotPicker";
import { Lock, Pin } from "./Icons";

const CHIP: Record<string, string> = {
  requested: "chip-warn", confirmed: "chip-verified", done: "chip-brand", no_show: "chip-danger", cancelled: "", declined: "chip-danger",
};

const DECLINE_REASONS = ["That time doesn't suit me", "The home is already promised to someone", "Looking for a different kind of tenant"];

type Props = { visit: VisitCardData; showListing?: boolean; showChat?: boolean; onChanged?: () => void };

// One visit with its status and the buttons this person can use right now.
// The server decides what's allowed (lib/visits/rules.ts); this only shows those actions.
export function VisitCard({ visit: v, showListing, showChat = true, onChanged }: Props) {
  const router = useRouter();
  const [mode, setMode] = useState<"" | "decline" | "reschedule" | "cancel">("");
  const [reason, setReason] = useState("");
  const [slot, setSlot] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const can = (a: VisitAction) => v.actions.includes(a);
  const other = v.role === "renter" ? v.owner_name : v.renter_name;

  async function act(action: VisitAction, extra: Record<string, string> = {}) {
    setBusy(true);
    setError("");
    try {
      const r = await fetch(`/api/visits/${v.id}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action, ...extra }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error ?? "That didn't work. Please try again.");
      setMode("");
      setReason("");
      setSlot(null);
      window.dispatchEvent(new Event("inbox-changed"));
      if (onChanged) onChanged();
      else router.refresh();
    } catch (e) {
      setError(e instanceof Error && e.message !== "Failed to fetch" ? e.message : "You seem to be offline. Try again when you're connected.");
    } finally {
      setBusy(false);
    }
  }

  // A short line saying what happens next.
  const next =
    v.status === "requested"
      ? v.awaiting === v.role
        ? v.role === "owner" ? `${other} would like to visit. Confirm, or suggest another time.` : `${other} suggested this time. Accept it, or pick another.`
        : `Waiting for ${other} to reply.`
      : v.status === "confirmed"
        ? v.actions.includes("done") ? "Did the visit happen?" : v.role === "renter" ? `${other} is expecting you.` : `${other} is coming.`
        : null;

  return (
    <div className="card card-pad stack visit-card" style={{ gap: 10 }}>
      <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
        <div>
          <div className="visit-when">{v.slot_label}</div>
          <div className="small muted">
            {v.role === "owner" ? `${v.renter_name} · ` : ""}{v.people} {v.people === 1 ? "person" : "people"}
            {v.mover ? ` · ${TENANT_PREFS[v.mover as keyof typeof TENANT_PREFS] ?? v.mover}` : ""}
          </div>
        </div>
        <span className={`chip ${CHIP[v.status]}`}>
          {v.status === "requested" && v.awaiting === "renter" ? "New time suggested" : VISIT_STATUS[v.status]}
        </span>
      </div>

      {showListing ? (
        <Link href={`/listing/${v.listing_id}`} className="small"><b>{v.listing_title}</b>{v.locality_name ? ` · ${v.locality_name}` : ""}</Link>
      ) : null}
      {v.note ? <p className="small" style={{ margin: 0 }}>“{v.note}”</p> : null}
      {v.reason && (v.status === "declined" || v.status === "cancelled") ? (
        <p className="small muted" style={{ margin: 0 }}>
          {v.status === "declined" ? "Reason" : v.cancelled_by === "system" ? "Closed" : `Cancelled by ${v.cancelled_by === v.role ? "you" : other}`}: {v.reason}
        </p>
      ) : null}
      {next ? <p className="small" style={{ margin: 0 }}>{next}</p> : null}

      {v.role === "renter" && v.address ? (
        <div className="address-box">
          <div className="row" style={{ gap: 8, flexWrap: "nowrap", alignItems: "flex-start" }}>
            <Pin size={18} />
            <div>
              <b>Exact address</b>
              <div>{v.address.address_line || "The owner hasn't typed the address. Use the map pin below."}</div>
            </div>
          </div>
          {v.address.directions ? (
            <a className="btn btn-secondary btn-sm" href={v.address.directions} target="_blank" rel="noopener noreferrer">Get directions</a>
          ) : null}
          <p className="tiny muted" style={{ margin: 0 }}>Shown until the end of the day after your visit. Please keep it private.</p>
        </div>
      ) : v.role === "renter" && (v.status === "requested" || v.status === "confirmed") ? (
        <p className="tiny muted row" style={{ margin: 0, gap: 6, flexWrap: "nowrap", alignItems: "flex-start" }}><Lock size={14} /> <span>You&apos;ll see the exact address once the visit is confirmed.</span></p>
      ) : null}

      {mode === "reschedule" ? (
        <div className="stack" style={{ gap: 8 }}>
          <b className="small">Pick a new time</b>
          <SlotPicker listingId={v.listing_id} visitId={v.id} value={slot} onChange={setSlot} ownerHint={v.role === "owner"} />
          <input className="input" placeholder="Add a note (optional)" value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} />
          <div className="row">
            <button className="btn btn-primary btn-sm" disabled={!slot || busy} onClick={() => act("reschedule", { slotStart: slot!, reason })}>Suggest this time</button>
            <button className="btn btn-ghost btn-sm" onClick={() => setMode("")}>Back</button>
          </div>
        </div>
      ) : mode === "decline" ? (
        <div className="stack" style={{ gap: 8 }}>
          <b className="small">Tell {other} why</b>
          <div className="choices">
            {DECLINE_REASONS.map((r) => <button key={r} type="button" className="choice" aria-pressed={reason === r} onClick={() => setReason(r)}>{r}</button>)}
          </div>
          <input className="input" placeholder="Or type a reason" value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} />
          <div className="row">
            <button className="btn btn-danger btn-sm" disabled={reason.trim().length < 3 || busy} onClick={() => act("decline", { reason })}>Decline visit</button>
            <button className="btn btn-ghost btn-sm" onClick={() => setMode("")}>Back</button>
          </div>
        </div>
      ) : mode === "cancel" ? (
        <div className="stack" style={{ gap: 8 }}>
          <b className="small">Cancel the visit on {v.slot_label}?</b>
          <input className="input" placeholder={`Reason for ${other} (optional)`} value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} />
          <div className="row">
            <button className="btn btn-danger btn-sm" disabled={busy} onClick={() => act("cancel", { reason })}>Yes, cancel it</button>
            <button className="btn btn-ghost btn-sm" onClick={() => setMode("")}>Keep the visit</button>
          </div>
        </div>
      ) : v.actions.length || (showChat && v.conversation_id) ? (
        <div className="row">
          {can("confirm") ? <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => act("confirm")}>{v.role === "owner" ? "Confirm visit" : "Accept this time"}</button> : null}
          {can("done") ? <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => act("done")}>Visited</button> : null}
          {can("no_show") ? <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => act("no_show")}>Didn&apos;t come</button> : null}
          {can("reschedule") ? <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => { setMode("reschedule"); setReason(""); }}>{v.role === "owner" && v.status === "requested" && v.awaiting === "owner" ? "Suggest another time" : "Change time"}</button> : null}
          {can("decline") ? <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => { setMode("decline"); setReason(""); }}>Decline</button> : null}
          {can("cancel") && !can("decline") ? <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => { setMode("cancel"); setReason(""); }}>Cancel</button> : null}
          {showChat && v.conversation_id ? <Link href={`/inbox/${v.conversation_id}`} className="btn btn-ghost btn-sm">Message {other}</Link> : null}
        </div>
      ) : null}
      {error ? <p className="error-text" role="alert" style={{ margin: 0 }}>{error}</p> : null}
    </div>
  );
}
