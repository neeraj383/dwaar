"use client";
import { useState } from "react";

// Puts a finished 3D room in the public 3D showcase (/3d), or takes it out (Part 33). While it's in, the room's model
// and pictures are public, so only switch it on with the owner's agreement.
export function ShowcaseToggle({ sceneId, on, title, ready }: { sceneId: number; on: boolean; title: string; ready: boolean }) {
  const [showcase, setShowcase] = useState(on);
  const [name, setName] = useState(title);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  async function save(next: boolean) {
    setBusy(true);
    setMsg("");
    try {
      const r = await fetch(`/api/admin/scene3d/${sceneId}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ showcase: next, title: name }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error ?? "That didn't save.");
      setShowcase(next);
      setMsg(next ? "In the showcase" : "Taken out");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "That didn't save.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="row" style={{ gap: 8 }}>
      <label className="sr-only" htmlFor={`sc-${sceneId}`}>Showcase title</label>
      <input id={`sc-${sceneId}`} className="input" style={{ flex: 1, minWidth: 140 }} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="Title on the showcase" />
      <button type="button" className={`btn btn-sm ${showcase ? "btn-ghost" : "btn-secondary"}`} disabled={busy || (!ready && !showcase)} onClick={() => save(!showcase)}>
        {showcase ? "Take out of the showcase" : "Show in the 3D showcase"}
      </button>
      {msg ? <span className="small muted" role="status">{msg}</span> : null}
    </div>
  );
}
