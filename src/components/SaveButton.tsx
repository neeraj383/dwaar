"use client";
import { useEffect, useState } from "react";

type Labels = { add: string; added: string; short: string };
type Props = { listingId: number; saved: boolean | null; variant?: "icon" | "full"; labels?: Labels }; // saved null = not logged in
const EN: Labels = { add: "Save to shortlist", added: "Saved to shortlist", short: "Saved" };

const PENDING = "pendingSave";

// The heart: save to shortlist. Logged-out renters are sent to log in, then the home is saved when they come back.
export function SaveButton({ listingId, saved: initial, variant = "icon", labels: L = EN }: Props) {
  const [saved, setSaved] = useState(!!initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // Finish a save that was started before logging in.
  useEffect(() => {
    if (initial === null) return;
    try {
      if (sessionStorage.getItem(PENDING) === String(listingId)) {
        sessionStorage.removeItem(PENDING);
        if (!initial) void toggle(true);
      }
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function toggle(want = !saved) {
    if (initial === null) {
      try { sessionStorage.setItem(PENDING, String(listingId)); } catch {}
      window.location.href = `/login?next=${encodeURIComponent(location.pathname + location.search)}`;
      return;
    }
    setBusy(true);
    setError("");
    setSaved(want); // show it straight away; undo if the server says no
    const res = await fetch(want ? "/api/shortlist" : `/api/shortlist/${listingId}`, {
      method: want ? "POST" : "DELETE",
      headers: { "content-type": "application/json" },
      body: want ? JSON.stringify({ listingId }) : undefined,
    });
    setBusy(false);
    if (!res.ok) {
      setSaved(!want);
      setError((await res.json().catch(() => ({}))).error || "Couldn't update your shortlist.");
    }
    window.dispatchEvent(new CustomEvent("shortlist-changed"));
  }

  const label = saved ? L.added : L.add;
  return (
    <>
      <button
        type="button"
        className={variant === "icon" ? `save-btn ${saved ? "on" : ""}` : `btn ${saved ? "btn-secondary" : "btn-ghost"} btn-block`}
        aria-pressed={saved}
        aria-label={variant === "icon" ? label : undefined}
        title={error || label}
        disabled={busy}
        onClick={(e) => { e.preventDefault(); e.stopPropagation(); void toggle(); }}
      >
        <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.5-7 10-7 10z" fill={saved ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
        </svg>
        {variant === "full" ? <span>{saved ? L.short : L.add}</span> : null}
      </button>
      {error && variant === "full" ? <p className="error-text small" role="alert">{error}</p> : null}
    </>
  );
}
