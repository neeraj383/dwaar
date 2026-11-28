"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

// The 7-day check on the owner's page: one tap for "Yes, still available", one for "It's rented".
export function StillAvailable({ listingId, expiresOn, asked }: { listingId: number; expiresOn: string | null; asked: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  // "Yes" keeps this card on screen to say thanks; "It's rented" refreshes the page (the status changed).
  async function post(url: string, body?: object, ok?: string, refresh = false) {
    setBusy(true);
    setError("");
    try {
      const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error ?? "That didn't work. Please try again.");
      setDone(ok ?? "");
      if (refresh) router.refresh();
    } catch (e) {
      setError(e instanceof Error && e.message !== "Failed to fetch" ? e.message : "You seem to be offline. Try again.");
    } finally {
      setBusy(false);
    }
  }

  if (done) return <div className="banner banner-ok" role="status">{done}</div>;
  return (
    <div className={`banner ${asked ? "banner-warn" : "banner-info"}`} style={{ display: "block" }}>
      <b>{asked ? "Is this home still available?" : "Still available?"}</b>
      <div className="small" style={{ margin: "4px 0 10px" }}>
        {asked
          ? `Please answer${expiresOn ? ` by ${expiresOn}` : ""}, or we'll hide it so renters don't waste a trip.`
          : "Renters trust homes that were confirmed recently. Tap whenever it's still free."}
      </div>
      <div className="row">
        <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => post(`/api/owner/listings/${listingId}/confirm`, undefined, "Thanks! We'll ask again in 7 days.")}>Yes, still available</button>
        <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => post(`/api/owner/listings/${listingId}/status`, { to: "rented" }, "Marked as rented. Congratulations!", true)}>It&apos;s rented</button>
      </div>
      {error ? <p className="error-text" role="alert" style={{ margin: "8px 0 0" }}>{error}</p> : null}
    </div>
  );
}
