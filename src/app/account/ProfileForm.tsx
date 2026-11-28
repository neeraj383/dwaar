"use client";
import { useState } from "react";

const LANGUAGES: [string, string][] = [
  ["en", "English"],
  ["hi", "हिन्दी (Hindi)"],
  ["kn", "ಕನ್ನಡ (Kannada)"],
  ["ta", "தமிழ் (Tamil)"],
  ["te", "తెలుగు (Telugu)"],
  ["mr", "मराठी (Marathi)"],
];

type Props = {
  initial: { name: string; language: string; role: "renter" | "owner" };
  next: string | null; // set during sign-up: where to go after saving
};

// Edits name, language and role, then saves through PATCH /api/me.
export function ProfileForm({ initial, next }: Props) {
  const [name, setName] = useState(initial.name);
  const [language, setLanguage] = useState(initial.language);
  const [role, setRole] = useState(initial.role);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSaved(false);
    if (name.trim().length < 2) {
      setError("Please enter your name (at least 2 letters).");
      return;
    }
    setBusy(true);
    const res = await fetch("/api/me", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name, language, role }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) {
      setError(data.error || "Couldn't save. Please try again.");
      return;
    }
    if (next) {
      window.location.href = role === "owner" && next === "/" ? "/owner" : next;
      return;
    }
    setSaved(true);
    // Refresh so the header shows the new name and menu.
    window.location.reload();
  }

  return (
    <form className="card card-pad stack" onSubmit={save} noValidate>
      <label className="field">
        <span>Your name</span>
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={60} placeholder="e.g. Asha Kumar" />
      </label>

      <label className="field">
        <span>Language</span>
        <select className="select" value={language} onChange={(e) => setLanguage(e.target.value)}>
          {LANGUAGES.map(([code, label]) => (
            <option key={code} value={code}>{label}</option>
          ))}
        </select>
        <div className="help">The app is in English for now. We'll switch to your language as soon as it's ready.</div>
      </label>

      <fieldset className="segmented" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="field" style={{ fontWeight: 600, fontSize: "0.92rem", marginBottom: 6 }}>I am</legend>
        <label>
          <input type="radio" name="role" checked={role === "renter"} onChange={() => setRole("renter")} />
          <b>Looking for a home</b>
          <small>Renter</small>
        </label>
        <label>
          <input type="radio" name="role" checked={role === "owner"} onChange={() => setRole("owner")} />
          <b>Renting out a home</b>
          <small>Owner</small>
        </label>
      </fieldset>

      {error ? <p className="error-text" role="alert">{error}</p> : null}
      {saved ? <p className="banner banner-ok" role="status">Saved.</p> : null}
      <button className="btn btn-primary btn-lg btn-block" disabled={busy}>
        {busy ? "Saving…" : next ? "Continue" : "Save changes"}
      </button>
    </form>
  );
}
