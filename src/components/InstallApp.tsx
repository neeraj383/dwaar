"use client";
import { useEffect, useRef, useState } from "react";
import type { InstallOffer } from "./AppSetup";

type Mode = "hidden" | "prompt" | "ios" | "installed";

function isStandalone(): boolean {
  return window.matchMedia?.("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}
function isIos(): boolean {
  const ua = navigator.userAgent;
  return /iPhone|iPad|iPod/.test(ua) || (ua.includes("Macintosh") && navigator.maxTouchPoints > 1);
}

// "Install the app": Android (and desktop Chrome/Edge) get the browser's own install box in one tap;
// iPhone and iPad get the two-step "Share → Add to Home Screen" guide. Hidden once installed, or where
// the browser can't install apps. `variant="card"` is the bigger version for owner pages.
export function InstallApp({ variant = "link" }: { variant?: "link" | "card" }) {
  const [mode, setMode] = useState<Mode>("hidden");
  const guide = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const decide = () => {
      if (isStandalone()) return setMode("hidden");
      if ((window as Window & { __dwaarInstall?: InstallOffer | null }).__dwaarInstall) return setMode("prompt");
      setMode(isIos() ? "ios" : "hidden");
    };
    decide();
    const installed = () => setMode("installed");
    window.addEventListener("dwaar:install-offer", decide);
    window.addEventListener("dwaar:installed", installed);
    return () => {
      window.removeEventListener("dwaar:install-offer", decide);
      window.removeEventListener("dwaar:installed", installed);
    };
  }, []);

  async function install() {
    if (mode === "ios") {
      guide.current?.showModal();
      return;
    }
    const w = window as Window & { __dwaarInstall?: InstallOffer | null };
    const offer = w.__dwaarInstall;
    if (!offer) return;
    await offer.prompt();
    const choice = await offer.userChoice;
    w.__dwaarInstall = null; // an offer can be used once
    setMode(choice.outcome === "accepted" ? "installed" : "hidden");
  }

  if (mode === "hidden") return null;
  if (mode === "installed") return <span className="small" role="status">App installed ✓ Open Moovin from your home screen.</span>;

  const button = (
    <button ref={opener} type="button" className={variant === "card" ? "btn btn-primary" : "btn btn-ghost btn-sm"} onClick={() => void install()}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 3v12m0 0-4-4m4 4 4-4" /><path d="M5 17v2a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-2" />
      </svg>
      Install the app
    </button>
  );

  return (
    <>
      {variant === "card" ? (
        <div className="card card-pad install-card">
          <img src="/icons/icon-192.png" alt="" width="48" height="48" />
          <div>
            <b>Get the Moovin app</b>
            <p className="small muted" style={{ margin: 0 }}>Opens full screen from your home screen, and your shots stay safe offline. No app store needed.</p>
          </div>
          {button}
        </div>
      ) : button}
      {mode === "ios" ? (
        <dialog ref={guide} className="filter-sheet" aria-label="Install on iPhone" onClose={() => opener.current?.focus()}>
          <div className="stack">
            <div className="row" style={{ justifyContent: "space-between" }}>
              <h2 style={{ fontSize: "1.2rem", margin: 0 }}>Add Moovin to your home screen</h2>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => guide.current?.close()}>Close</button>
            </div>
            <ol className="install-steps">
              <li>
                <span className="install-icon" aria-hidden="true">
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 15V3m0 0-4 4m4-4 4 4" /><path d="M6 11H5a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-6a2 2 0 0 0-2-2h-1" /></svg>
                </span>
                <span>Tap <b>Share</b> in Safari&apos;s toolbar (at the bottom, or at the top on iPad).</span>
              </li>
              <li>
                <span className="install-icon" aria-hidden="true">＋</span>
                <span>Scroll down and tap <b>Add to Home Screen</b>, then <b>Add</b>.</span>
              </li>
            </ol>
            <p className="small muted" style={{ margin: 0 }}>Don&apos;t see &quot;Add to Home Screen&quot;? Open this page in Safari and try again.</p>
          </div>
        </dialog>
      ) : null}
    </>
  );
}
