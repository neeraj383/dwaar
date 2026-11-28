"use client";
import { useState } from "react";

type Props = {
  url: string;
  body: Record<string, unknown>;
  label: string;
  danger?: boolean;
  primary?: boolean;
  // A note box shown before sending: required (take down) or optional (dismiss, clear).
  note?: { required: boolean; placeholder: string; quick?: string[] };
  confirmLabel?: string;
};

// One admin action button. With `note`, it opens a small box in the page (no browser pop-up) first.
// The server checks the admin's role; errors are shown here.
export function AdminAction({ url, body, label, danger, primary, note, confirmLabel }: Props) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function send() {
    setBusy(true);
    setError("");
    try {
      const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...body, note: text }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error ?? "That didn't work. Please try again.");
      window.location.reload();
    } catch (e) {
      setError(e instanceof Error && e.message !== "Failed to fetch" ? e.message : "You seem to be offline. Try again.");
      setBusy(false);
    }
  }

  const cls = `btn btn-sm ${danger ? "btn-danger" : primary ? "btn-primary" : "btn-ghost"}`;
  if (note && open) {
    return (
      <div className="stack admin-note" style={{ gap: 6, flexBasis: "100%" }}>
        <textarea className="input" style={{ minHeight: 70 }} value={text} maxLength={500} placeholder={note.placeholder} onChange={(e) => setText(e.target.value)} />
        {note.quick ? (
          <div className="quick">{note.quick.map((q) => <button key={q} type="button" onClick={() => setText(q)}>{q}</button>)}</div>
        ) : null}
        {error ? <p className="error-text" role="alert" style={{ margin: 0 }}>{error}</p> : null}
        <div className="row">
          <button className={cls} disabled={busy || (note.required && text.trim().length < 5)} onClick={send}>{busy ? "Saving…" : confirmLabel ?? label}</button>
          <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => { setOpen(false); setError(""); }}>Back</button>
        </div>
      </div>
    );
  }
  return (
    <>
      <button className={cls} disabled={busy} onClick={() => (note ? setOpen(true) : send())}>{busy ? "Saving…" : label}</button>
      {error ? <span className="error-text" role="alert">{error}</span> : null}
    </>
  );
}
