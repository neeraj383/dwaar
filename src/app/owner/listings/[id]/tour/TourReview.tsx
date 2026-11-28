"use client";
import { celebrate } from "@/lib/client/celebrate";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { TourView } from "@/lib/tours";
import { ShieldCheck, Warning } from "@/components/Icons";
import { TourViewer } from "@/components/TourViewer";

type Props = { listingId: number; title: string; initial: TourView | null };

const dateIN = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });

// Review screen: check each room, place arrows on doorways, pick a cover, then publish.
export function TourReview({ listingId, title, initial }: Props) {
  const [tour, setTour] = useState(initial);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const base = `/api/owner/listings/${listingId}/tour`;

  const reload = useCallback(async () => {
    const res = await fetch(base);
    if (res.ok) setTour((await res.json()).tour);
  }, [base]);

  // While the tour (or a room's 3D model) is being built, check back every few seconds.
  const building3d = !!tour?.scenes.some((s) => s.three && (s.three.status === "queued" || s.three.status === "running"));
  useEffect(() => {
    if (tour?.status !== "processing" && !building3d) return;
    const t = setInterval(() => void reload(), building3d ? 6000 : 4000);
    return () => clearInterval(t);
  }, [tour?.status, building3d, reload]);

  async function send(method: string, url: string, body?: object) {
    setError("");
    setBusy(true);
    try {
      const res = await fetch(url, { method, headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Couldn't save. Please try again.");
      return data;
    } catch (err) {
      setError((err as Error).message);
      return null;
    } finally {
      setBusy(false);
    }
  }
  const edit = async (body: object) => {
    const data = await send("PATCH", base, body);
    if (data?.tour) setTour(data.tour);
  };

  if (!tour || tour.status === "draft") {
    return (
      <Shell listingId={listingId} title={title}>
        <div className="card card-pad stack">
          <h1 style={{ fontSize: "1.4rem", margin: 0 }}>{tour ? "Finish shooting first" : "No tour yet"}</h1>
          <p className="muted" style={{ margin: 0 }}>{tour ? "Some rooms still need to be shot or uploaded." : "Shoot your home room by room. It takes about 10 minutes."}</p>
          <Link href={`/owner/listings/${listingId}/capture`} className="btn btn-primary">{tour ? "Continue shooting" : "Start shooting"}</Link>
        </div>
      </Shell>
    );
  }
  if (tour.status === "processing") {
    return (
      <Shell listingId={listingId} title={title}>
        <div className="card card-pad stack" style={{ textAlign: "center" }}>
          <h1 style={{ fontSize: "1.4rem", margin: 0 }}>Putting your tour together…</h1>
          <p className="muted" style={{ margin: 0 }}>This usually takes under a minute. This page updates by itself.</p>
        </div>
      </Shell>
    );
  }
  if (tour.status === "failed") {
    return (
      <Shell listingId={listingId} title={title}>
        <div className="banner banner-warn"><div><b>We couldn&apos;t build this tour.</b> Some photos couldn&apos;t be read. Please shoot the home again; our team has been told.</div></div>
        <Link href={`/owner/listings/${listingId}/capture`} className="btn btn-primary">Shoot again</Link>
      </Shell>
    );
  }

  const live = tour.status === "published";
  return (
    <Shell listingId={listingId} title={title}>
      <div>
        <span className={`chip ${live ? "chip-verified" : "chip-brand"}`}>{live ? "Live on your listing" : "Ready for your review"}</span>
        <h1 style={{ fontSize: "1.5rem", marginTop: 8 }}>{live ? "Your tour" : "Check your tour"}</h1>
        <p className="muted" style={{ margin: 0 }}>
          {live ? "Renters can walk through it now. You can still rename rooms, move arrows or change the cover." : "Walk through each room. Put the arrows on the doorways, then publish."}
        </p>
      </div>

      {tour.verified ? (
        <div className="banner banner-ok"><ShieldCheck size={22} /><div><b>Verified tour.</b> Shot in the app at your home{tour.capturedAt ? ` on ${dateIN(tour.capturedAt)}` : ""}. Renters will see the Verified badge.</div></div>
      ) : (
        <div className="banner banner-warn"><Warning size={22} /><div><b>No Verified badge for this tour.</b> {tour.verifiedReason} To get it, shoot again at the home with location turned on.</div></div>
      )}
      {error ? <div className="banner banner-warn" role="alert">{error}</div> : null}

      <TourViewer
        tour={tour}
        edit={{
          onLink: (sceneId, targetId, yaw) => void edit({ action: "link", sceneId, targetId, yaw }),
          onUnlink: (linkId) => void edit({ action: "unlink", linkId }),
          onCover: (sceneId, seq) => void edit({ action: "cover", sceneId, seq }),
          onRetry3d: async (sceneId) => {
            const data = await send("POST", `${base}/3d`, { sceneId });
            if (data?.tour) setTour(data.tour);
          },
        }}
      />

      <div className="card">
        <div className="card-pad" style={{ paddingBottom: 0 }}><h2 style={{ fontSize: "1.1rem" }}>Rooms</h2></div>
        <ul className="home-list">
          {tour.scenes.map((s, i) => (
            <li key={s.id} className="home-row" style={{ cursor: "default", flexWrap: "wrap" }}>
              <input className="input" style={{ flex: "1 1 160px", minHeight: 44 }} defaultValue={s.name} maxLength={40} aria-label={`Name of room ${i + 1}`}
                onBlur={(e) => { if (e.target.value.trim() !== s.name) void edit({ action: "rename", sceneId: s.id, name: e.target.value }); }} />
              <span className="row" style={{ gap: 4 }}>
                <button className="btn btn-ghost btn-sm" disabled={busy || i === 0} onClick={() => void edit({ action: "move", sceneId: s.id, dir: "up" })} aria-label={`Move ${s.name} up`}>↑</button>
                <button className="btn btn-ghost btn-sm" disabled={busy || i === tour.scenes.length - 1} onClick={() => void edit({ action: "move", sceneId: s.id, dir: "down" })} aria-label={`Move ${s.name} down`}>↓</button>
                {!live ? (
                  <button className="btn btn-ghost btn-sm" disabled={busy} onClick={async () => {
                    const data = await send("POST", `${base}/reshoot`, { sceneId: s.id });
                    if (data?.captureUrl) window.location.href = data.captureUrl;
                  }}>Re-shoot</button>
                ) : null}
                <button className="btn btn-ghost btn-sm" disabled={busy || tour.scenes.length <= 1} onClick={() => void edit({ action: "hide", sceneId: s.id })}>Hide</button>
              </span>
            </li>
          ))}
        </ul>
      </div>

      <div className="card card-pad row" style={{ justifyContent: "space-between" }}>
        <div>
          <b>Floor plan</b>
          <p className="muted small" style={{ margin: 0 }}>Sketch the layout by dragging rooms on a grid. Renters love it.</p>
        </div>
        <Link href={`/owner/listings/${listingId}/floor-plan`} className="btn btn-secondary btn-sm">Sketch floor plan</Link>
      </div>

      {!live ? (
        <button className="btn btn-primary btn-lg btn-block" disabled={busy} onClick={async (e) => {
          const btn = e.currentTarget;
          const data = await send("POST", `${base}/publish`);
          if (data?.tour) {
            celebrate(btn);
            setTour(data.tour);
          }
        }}>
          {busy ? "Publishing…" : "Publish tour"}
        </button>
      ) : (
        <div className="row">
          <Link href={`/listing/${listingId}`} className="btn btn-primary">See it on your listing</Link>
          <Link href={`/owner/listings/${listingId}/capture`} className="btn btn-ghost">Shoot a new tour</Link>
        </div>
      )}
    </Shell>
  );
}

function Shell({ listingId, title, children }: { listingId: number; title: string; children: React.ReactNode }) {
  return (
    <div className="form-shell stack" style={{ paddingBottom: 24 }}>
      <Link href={`/owner/listings/${listingId}`} className="small">← {title}</Link>
      {children}
    </div>
  );
}
