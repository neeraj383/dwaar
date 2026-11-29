"use client";
import Link from "next/link";
import { useState } from "react";
import { Bell, Check } from "./Icons";

// "Save this search" on /rent (Part 31): saves the current filters with alerts on, so new homes that match are sent
// as updates (Inbox, push, WhatsApp when on). Logged-out visitors log in and come back to the same search.
export function SaveSearchButton({ query, loggedIn, label = "Save search", savedLabel = "Saved · alerts on" }: { query: string; loggedIn: boolean; label?: string; savedLabel?: string }) {
  const [state, setState] = useState<"" | "saving" | "saved">("");
  const [msg, setMsg] = useState("");
  if (!loggedIn) {
    return <Link className="btn btn-ghost btn-sm" href={`/login?next=${encodeURIComponent(`/rent${query ? `?${query}` : ""}`)}`}><Bell size={16} /> {label}</Link>;
  }
  async function save() {
    setState("saving");
    setMsg("");
    try {
      const r = await fetch("/api/searches", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error ?? "That didn't save. Please try again.");
      setState("saved");
    } catch (e) {
      setState("");
      setMsg(e instanceof Error && e.message !== "Failed to fetch" ? e.message : "You seem to be offline.");
    }
  }
  return (
    <span className="row" style={{ gap: 6 }}>
      {state === "saved" ? (
        <Link className="btn btn-ghost btn-sm" href="/searches"><Check size={16} /> {savedLabel}</Link>
      ) : (
        <button type="button" className="btn btn-ghost btn-sm" onClick={save} disabled={state === "saving"}><Bell size={16} /> {state === "saving" ? "…" : label}</button>
      )}
      {msg ? <span role="alert" className="small" style={{ color: "var(--danger)" }}>{msg}{/already saved/.test(msg) ? <> <Link href="/searches">See it</Link></> : null}</span> : null}
    </span>
  );
}
