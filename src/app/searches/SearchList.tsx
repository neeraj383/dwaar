"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { SavedSearch } from "@/lib/savedSearches";

// One saved search (Part 31): open it, turn alerts on or off, rename, delete.
function Row({ s }: { s: SavedSearch }) {
  const router = useRouter();
  const [mode, setMode] = useState<"" | "rename" | "delete">("");
  const [label, setLabel] = useState(s.label);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function call(method: "PATCH" | "DELETE", body?: object) {
    setBusy(true);
    setError("");
    try {
      const r = await fetch(`/api/searches/${s.id}`, { method, headers: body ? { "content-type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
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
    <li className="card card-pad stack saved-search">
      {mode === "rename" ? (
        <div className="row">
          <label className="field" style={{ flex: 1, minWidth: 0 }}><span className="sr-only">Name</span>
            <input className="input" value={label} maxLength={80} onChange={(e) => setLabel(e.target.value)} />
          </label>
          <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => call("PATCH", { label })}>Save</button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setMode(""); setLabel(s.label); }}>Cancel</button>
        </div>
      ) : (
        <Link href={`/rent${s.query ? `?${s.query}` : ""}`}><b>{s.label}</b></Link>
      )}
      <label className="check">
        <input type="checkbox" checked={!!s.alert} disabled={busy} onChange={(e) => call("PATCH", { alert: e.target.checked })} />
        <span>Tell me about new homes that match{s.last_alert_at ? <span className="small muted"> · last told {new Date(s.last_alert_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</span> : null}</span>
      </label>
      {mode === "delete" ? (
        <div className="row">
          <span className="small">Delete this search?</span>
          <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => call("DELETE")}>Yes, delete</button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setMode("")}>Keep it</button>
        </div>
      ) : mode === "" ? (
        <div className="row">
          <Link href={`/rent${s.query ? `?${s.query}` : ""}`} className="btn btn-secondary btn-sm">Show homes</Link>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setMode("rename")}>Rename</button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setMode("delete")}>Delete</button>
        </div>
      ) : null}
      {error ? <p role="alert" className="small" style={{ color: "var(--danger)", margin: 0 }}>{error}</p> : null}
    </li>
  );
}

export function SearchList({ searches }: { searches: SavedSearch[] }) {
  return <ul className="stack" style={{ listStyle: "none", margin: 0, padding: 0 }}>{searches.map((s) => <Row key={s.id} s={s} />)}</ul>;
}
