"use client";
import { useState } from "react";

// Opt in or out of WhatsApp visit confirmations and reminders. Updates always show in the app's Inbox too.
export function WhatsappToggle({ initial }: { initial: boolean }) {
  const [on, setOn] = useState(initial);
  const [msg, setMsg] = useState("");
  async function change(next: boolean) {
    setOn(next);
    setMsg("");
    try {
      const r = await fetch("/api/me", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ whatsapp: next }) });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? "Couldn't save");
      setMsg(next ? "WhatsApp updates are on." : "WhatsApp updates are off.");
    } catch (e) {
      setOn(!next);
      setMsg(e instanceof Error && e.message !== "Failed to fetch" ? e.message : "You seem to be offline. Try again.");
    }
  }
  return (
    <div className="stack" style={{ gap: 6 }}>
      <label className="check">
        <input type="checkbox" checked={on} onChange={(e) => change(e.target.checked)} />
        <span>Send visit confirmations and reminders on WhatsApp</span>
      </label>
      {msg ? <p className="small muted" role="status" style={{ margin: 0 }}>{msg}</p> : null}
    </div>
  );
}
