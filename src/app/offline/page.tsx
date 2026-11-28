import type { Metadata } from "next";
import { OfflineRetry } from "./OfflineRetry";

export const metadata: Metadata = { title: "You're offline", robots: { index: false, follow: false } };
// Built once and stored by the service worker (public/sw.js), so it must not depend on who is logged in.
export const dynamic = "force-static";

// Shown by the installed app when a page can't load because there's no network.
export default function Offline() {
  return (
    <div className="wrap page">
      <div className="form-shell stack offline">
        <div className="offline-art" aria-hidden="true">
          <svg viewBox="0 0 120 90" width="120" height="90">
            <path d="M20 80V42a40 40 0 0 1 80 0v38" className="oa-door" />
            <path d="M42 80V52a18 18 0 0 1 36 0v28" className="oa-inner" />
            <circle cx="60" cy="14" r="6" className="oa-dot" />
          </svg>
        </div>
        <h1 style={{ margin: 0 }}>You&apos;re offline</h1>
        <p className="muted" style={{ margin: 0 }}>
          This page needs the internet. Check your Wi-Fi or mobile data and try again.
        </p>
        <div className="card card-pad stack" style={{ gap: 6 }}>
          <b>Shooting a tour?</b>
          <p className="small" style={{ margin: 0 }}>
            Your shots are safe on this phone. They upload by themselves when you open the shoot screen again with a connection.
          </p>
        </div>
        <OfflineRetry />
      </div>
    </div>
  );
}
