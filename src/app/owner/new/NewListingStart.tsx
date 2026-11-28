"use client";
import { useState } from "react";

type Parsed = { fields: Record<string, unknown>; found: string[]; removedPhones: number };

// Two ways in: paste an ad you already posted somewhere, or start with an empty form.
export function NewListingStart() {
  const [text, setText] = useState("");
  const [parsed, setParsed] = useState<Parsed | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<"" | "read" | "create">("");

  async function post(url: string, body: object) {
    const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({ error: "Network problem. Please try again." }));
    if (!res.ok) throw new Error(data.error || "Something went wrong. Please try again.");
    return data;
  }

  async function readAd() {
    setError("");
    setParsed(null);
    setBusy("read");
    try {
      setParsed(await post("/api/parse-listing", { text }));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy("");
    }
  }

  async function create(prefill: Record<string, unknown>, source: "paste" | "owner") {
    setError("");
    setBusy("create");
    try {
      const data = await post("/api/owner/listings", { prefill, source });
      window.location.href = `/owner/listings/${data.id}/edit`;
    } catch (err) {
      setError((err as Error).message);
      setBusy("");
    }
  }

  return (
    <div className="stack">
      <div className="card card-pad stack">
        <div>
          <h2 style={{ fontSize: "1.15rem", marginBottom: 4 }}>Already listed it somewhere?</h2>
          <p className="muted small" style={{ margin: 0 }}>
            Paste the text of your own ad from another website, a WhatsApp group or your notes. We'll fill in what we can, and
            you check everything before it goes live.
          </p>
        </div>
        <label className="field">
          <span className="sr-only">Your ad text</span>
          <textarea
            className="input"
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={5000}
            placeholder={"e.g. 2BHK semi-furnished flat in HSR Layout. Rent 28k, deposit 1.5 lakh, maintenance 2500. 1100 sqft, 3rd floor. Family preferred. Car parking, lift. Available from 1st Dec."}
          />
        </label>
        {!parsed ? (
          <button type="button" className="btn btn-secondary btn-block" onClick={readAd} disabled={busy !== "" || text.trim().length < 15}>
            {busy === "read" ? "Reading…" : "Fill the form from my ad"}
          </button>
        ) : parsed.found.length ? (
          <div className="stack">
            <div className="banner banner-ok">
              <div>
                <b>We found {parsed.found.length} details:</b>
                <div className="row" style={{ marginTop: 8 }}>
                  {parsed.found.map((f) => <span key={f} className="chip">{f}</span>)}
                </div>
              </div>
            </div>
            {parsed.removedPhones ? (
              <p className="small muted" style={{ margin: 0 }}>
                We took out {parsed.removedPhones === 1 ? "a phone number" : `${parsed.removedPhones} phone numbers`}. Renters reach you through chat, so
                your number stays private.
              </p>
            ) : null}
            <div className="row">
              <button type="button" className="btn btn-primary" onClick={() => create(parsed.fields, "paste")} disabled={busy !== ""}>
                {busy === "create" ? "Starting…" : "Continue with these details"}
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => setParsed(null)}>Edit the text</button>
            </div>
          </div>
        ) : (
          <div className="banner banner-warn">
            We couldn't find rent, size or locality in that text. Try pasting the full ad, or start from scratch below.
          </div>
        )}
      </div>

      <div className="card card-pad row" style={{ justifyContent: "space-between" }}>
        <div>
          <h2 style={{ fontSize: "1.05rem", margin: 0 }}>Start from scratch</h2>
          <p className="muted small" style={{ margin: 0 }}>Takes about 5 minutes.</p>
        </div>
        <button type="button" className="btn btn-ghost" onClick={() => create({}, "owner")} disabled={busy !== ""}>
          Start empty form
        </button>
      </div>

      {error ? <p className="error-text" role="alert">{error}</p> : null}
    </div>
  );
}
