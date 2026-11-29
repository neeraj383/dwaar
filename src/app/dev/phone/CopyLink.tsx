"use client";
import { useState } from "react";

// The phone link with Copy and "Send to myself on WhatsApp".
export function CopyLink({ link }: { link: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }
  return (
    <div className="stack" style={{ gap: 10 }}>
      <label className="field" htmlFor="phone-link">Phone link</label>
      <input id="phone-link" className="input" readOnly value={link} onFocus={(e) => e.currentTarget.select()} />
      <div className="row">
        <button type="button" className="btn btn-primary" onClick={copy}>{copied ? "Copied ✓" : "Copy link"}</button>
        <a className="btn btn-whatsapp" href={`https://wa.me/?text=${encodeURIComponent(`Moovin phone link: ${link}`)}`} target="_blank" rel="noopener noreferrer">
          Send to myself on WhatsApp
        </a>
      </div>
    </div>
  );
}
