"use client";
import { useEffect } from "react";
import { reportError } from "@/lib/client/reportError";

// Mounted once in the root layout:
//   1. registers the service worker (public/sw.js) on secure pages (https, or localhost);
//   2. catches Android Chrome's install offer ("beforeinstallprompt"), which can arrive before any button is on
//      screen, and keeps it for InstallApp;
//   3. reports uncaught browser errors to /api/client-errors (Part 23; at most 5 a page load).
export type InstallOffer = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
type W = Window & { __dwaarInstall?: InstallOffer | null };

export function AppSetup() {
  useEffect(() => {
    const w = window as W;
    const onOffer = (e: Event) => {
      e.preventDefault(); // we show our own button instead of the browser's mini bar
      w.__dwaarInstall = e as InstallOffer;
      window.dispatchEvent(new Event("dwaar:install-offer"));
    };
    const onInstalled = () => {
      w.__dwaarInstall = null;
      window.dispatchEvent(new Event("dwaar:installed"));
    };
    const onError = (e: ErrorEvent) => reportError(e.error ?? e.message);
    const onRejection = (e: PromiseRejectionEvent) => reportError(e.reason);
    window.addEventListener("beforeinstallprompt", onOffer);
    window.addEventListener("appinstalled", onInstalled);
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    if ("serviceWorker" in navigator && window.isSecureContext) {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => { /* the site still works without it */ });
    }
    return () => {
      window.removeEventListener("beforeinstallprompt", onOffer);
      window.removeEventListener("appinstalled", onInstalled);
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);
  return null;
}
