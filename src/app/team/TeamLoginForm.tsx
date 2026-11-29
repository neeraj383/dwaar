"use client";
import { useState } from "react";

// The team's name-and-code form (Part 35). On success it goes to every home in the admin listings.
export function TeamLoginForm() {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    try {
      const r = await fetch("/api/team-login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: f.get("name"), code: f.get("code") }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setError(j.error ?? "Something went wrong. Try again."); return; }
      window.location.href = j.next ?? "/admin/listings";
    } catch {
      setError("You seem to be offline. Check the connection and try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="stack" onSubmit={submit}>
      <label className="field"><span>Name</span><input className="input" name="name" autoComplete="username" required /></label>
      <label className="field"><span>Code</span><input className="input" name="code" type="password" inputMode="numeric" autoComplete="current-password" required /></label>
      {error ? <p className="error-text" role="alert" style={{ margin: 0 }}>{error}</p> : null}
      <button className="btn btn-primary btn-block" type="submit" disabled={busy}>{busy ? "Checking…" : "Log in"}</button>
    </form>
  );
}
