"use client";
import { useState } from "react";

// Block or unblock the other person in a chat, with a confirm step in the page.
export function BlockButton({ conversationId, name, blocked }: { conversationId: number; name: string; blocked: boolean }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function send(block: boolean) {
    setBusy(true);
    setError("");
    try {
      const r = await fetch(`/api/chats/${conversationId}/block`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ block }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error ?? "That didn't work. Please try again.");
      window.location.reload();
    } catch (e) {
      setError(e instanceof Error && e.message !== "Failed to fetch" ? e.message : "You seem to be offline.");
      setBusy(false);
    }
  }

  if (blocked) return <button type="button" className="linklike small" disabled={busy} onClick={() => send(false)}>Unblock {name}</button>;
  if (!asking) return <button type="button" className="linklike small" onClick={() => setAsking(true)}>Block {name}</button>;
  return (
    <span className="block-confirm stack" style={{ gap: 6 }}>
      <span className="small">Block {name}? They won&apos;t be able to message you or book visits, and upcoming visits between you are cancelled. They aren&apos;t told.</span>
      <span className="row" style={{ gap: 6 }}>
        <button type="button" className="btn btn-danger btn-sm" disabled={busy} onClick={() => send(true)}>{busy ? "Blocking…" : `Block ${name}`}</button>
        <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => setAsking(false)}>Keep chatting</button>
      </span>
      {error ? <span className="error-text small" role="alert">{error}</span> : null}
    </span>
  );
}
