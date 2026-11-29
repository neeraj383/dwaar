"use client";
import { useState } from "react";

// Approves an owner's floor plan (Part 35). Saving the plan again clears the approval, so changes get looked at too.
export function ApprovePlan({ listingId, approvedAt }: { listingId: number; approvedAt: string | null }) {
  const [done, setDone] = useState<string | null>(approvedAt);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function approve() {
    setBusy(true);
    setErr("");
    try {
      const r = await fetch(`/api/admin/listings/${listingId}/floor-plan`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ approve: true }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error ?? "That didn't save. Try again.");
      setDone("just now");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "That didn't save. Try again.");
    } finally {
      setBusy(false);
    }
  }
  if (done) return <p className="small" role="status" style={{ margin: 0 }}><span className="chip chip-verified">✓ Floor plan approved {done}</span></p>;
  return (
    <div className="row" style={{ gap: 8 }}>
      <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={approve}>Approve floor plan</button>
      {err ? <span className="error-text small" role="alert">{err}</span> : null}
    </div>
  );
}
