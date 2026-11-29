"use client";
import { reducedMotion } from "@/lib/client/motion";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { TourScene, TourView } from "@/lib/tours";
import { angleDiff } from "@/lib/capture/spin";
import { watchOrientation, askMotionPermission } from "@/lib/client/sensors";
import { dataSaverOn } from "./DataSaverToggle";
import { ChevronLeft, ChevronRight, Close, Cube, Expand, Move, Star } from "./Icons";
import dynamic from "next/dynamic";
// Loaded only when "View in 3D" is tapped (Part 19), keeping the walking code out of the listing page.
const Splat3DViewer = dynamic(() => import("./Splat3DViewer").then((m) => m.Splat3DViewer), { ssr: false });

export type TourEdit = {
  onLink: (sceneId: number, targetId: number, yaw: number) => void;
  onUnlink: (linkId: number) => void;
  onCover: (sceneId: number, seq: number) => void;
  onRetry3d?: (sceneId: number) => void;
};

type Props = {
  tour: TourView;
  edit?: TourEdit; // owner review mode
  goTo?: { sceneId: number; n: number }; // jump to a room from outside (floor plan); n changes each request
  onScene?: (sceneId: number) => void;
  labels?: { look: string; stopLook: string; drag: string; sample?: string }; // translated on the server (renter pages)
  sampleScenes?: number[]; // rooms showing a sample photo instead of their test pictures (off the live site only)
};

const VIEW_FOV = 60; // degrees of the room visible across the screen
const LINK_VISIBLE_DEG = 34;

// Walk through a home: turn inside each room (drag, swipe, arrow keys, or turn the phone),
// and tap the arrows on doorways to move between rooms. A room list below works without dragging.
export function TourViewer({ tour, edit, goTo, onScene, labels, sampleScenes }: Props) {
  const L = { look: "Look around", stopLook: "Stop looking around", drag: "Drag to look around", sample: "Sample photos, not this home", ...labels };
  const scenes = tour.scenes;
  const [sceneId, setSceneId] = useState(scenes[0]?.id ?? 0);
  const [yaw, setYaw] = useState(0);
  const [photo, setPhoto] = useState(0);
  const [hd, setHd] = useState(true);
  const [started, setStarted] = useState(true);
  const [gyro, setGyro] = useState(false);
  const [loaded, setLoaded] = useState(0);
  const [linkTarget, setLinkTarget] = useState<number | "">("");
  const [show3d, setShow3d] = useState(false);
  const btn3d = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; yaw: number; t: number; v: number } | null>(null);
  const spinVel = useRef(0);
  const [width, setWidth] = useState(360);

  const scene = scenes.find((s) => s.id === sceneId) ?? scenes[0];
  const names = useMemo(() => new Map(scenes.map((s) => [s.id, s.name])), [scenes]);

  // Low-data phones (our Data saver switch, the browser's Data Saver, or 2G/3G) start with the cover and small images.
  // Nothing big loads until this check has run (the first render only shows the small cover).
  const [checked, setChecked] = useState(false);
  useEffect(() => {
    const c = (navigator as unknown as { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    if (dataSaverOn() || c?.saveData || ["slow-2g", "2g", "3g"].includes(c?.effectiveType ?? "")) {
      setHd(false);
      if (!edit) setStarted(false);
    }
    setChecked(true);
  }, [edit]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth || 360));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const openScene = useCallback((id: number, atYaw = 0) => {
    setSceneId(id);
    setYaw(atYaw);
    setPhoto(0);
    onScene?.(id);
  }, [onScene]);

  useEffect(() => {
    if (goTo && scenes.some((s) => s.id === goTo.sceneId)) openScene(goTo.sceneId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [goTo?.n]);

  // Preload the room's images so turning is smooth; show progress while they arrive.
  useEffect(() => {
    if (!checked || !started || !scene) return;
    setLoaded(0);
    let cancelled = false;
    for (const f of scene.frames) {
      const img = new Image();
      img.onload = img.onerror = () => !cancelled && setLoaded((n) => n + 1);
      img.src = (hd ? f.lg : f.sm ?? f.lg);
    }
    return () => { cancelled = true; };
  }, [scene, hd, started, checked]);

  // "Look around": turn the phone to turn in the room.
  useEffect(() => {
    if (!gyro) return;
    let base: number | null = null;
    let startYaw = 0;
    const stop = watchOrientation((o) => {
      if (base === null) { base = o.heading; startYaw = yaw; }
      setYaw(startYaw + angleDiff(o.heading, base));
    });
    return stop;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gyro, sceneId]);

  // A flick keeps turning a little and slows down (not when the phone asks for less motion).
  useEffect(() => {
    let raf = 0;
    const still = reducedMotion();
    const tick = () => {
      if (still) spinVel.current = 0;
      if (!drag.current && Math.abs(spinVel.current) > 0.02) {
        setYaw((y) => y + spinVel.current * 16);
        spinVel.current *= 0.92;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  if (!scene) return null;
  const isSpin = scene.mode === "spin" && scene.frames.length > 1;
  const degPerPx = VIEW_FOV / Math.max(width, 1);

  // The spin frame closest to where the viewer is facing.
  const frame = isSpin
    ? scene.frames.reduce((best, f) => (Math.abs(angleDiff(yaw, f.yaw ?? 0)) < Math.abs(angleDiff(yaw, best.yaw ?? 0)) ? f : best), scene.frames[0])
    : scene.frames[Math.min(photo, Math.max(scene.frames.length - 1, 0))];
  const offset = isSpin && frame ? Math.max(-14, Math.min(14, angleDiff(yaw, frame.yaw ?? 0))) : 0;

  function onPointerDown(e: React.PointerEvent) {
    if (gyro) return;
    try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* not capturable: moves still arrive */ }
    drag.current = { x: e.clientX, yaw, t: performance.now(), v: 0 };
    spinVel.current = 0;
  }
  function onPointerMove(e: React.PointerEvent) {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    if (isSpin) {
      const next = d.yaw - dx * degPerPx;
      const now = performance.now();
      d.v = (next - yaw) / Math.max(now - d.t, 1);
      d.t = now;
      setYaw(next);
    }
  }
  function onPointerUp(e: React.PointerEvent) {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    const dx = e.clientX - d.x;
    if (isSpin) spinVel.current = Math.max(-0.4, Math.min(0.4, d.v));
    else if (Math.abs(dx) > 40) step(dx < 0 ? 1 : -1);
  }
  function step(dir: number) {
    if (isSpin) setYaw((y) => Math.round((y + dir * 24) / 24) * 24);
    else setPhoto((p) => (p + dir + scene.frames.length) % scene.frames.length);
  }
  function onKey(e: React.KeyboardEvent) {
    if (e.key === "ArrowRight") { step(1); e.preventDefault(); }
    if (e.key === "ArrowLeft") { step(-1); e.preventDefault(); }
  }
  async function toggleGyro() {
    if (!gyro && !(await askMotionPermission())) return;
    setGyro((g) => !g);
  }
  function fullscreen() {
    const el = box.current?.parentElement;
    if (document.fullscreenElement) void document.exitFullscreen();
    else void el?.requestFullscreen?.().catch(() => {});
  }

  const visibleLinks = scene.links
    .map((l) => ({ ...l, diff: angleDiff(l.yaw, yaw) }))
    .filter((l) => !isSpin || Math.abs(l.diff) < LINK_VISIBLE_DEG);
  const src = frame ? (hd ? frame.lg : frame.sm ?? frame.lg) : null;
  const isCover = tour.cover?.sceneId === scene.id && tour.cover?.seq === frame?.seq;
  const loading = started && scene.frames.length > 0 && loaded < scene.frames.length;

  return (
    <div className="tv">
      <div
        ref={box}
        className={`tv-stage ${isSpin ? "spin" : ""}`}
        tabIndex={0}
        role="application"
        aria-roledescription="room viewer"
        aria-label={`${scene.name}. ${isSpin ? "Drag or use the arrow keys to look around." : "Swipe or use the arrow keys for more photos."}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => (drag.current = null)}
        onKeyDown={onKey}
      >
        {!checked ? (
          // Before the data check: just the small cover, so nothing large starts downloading.
          tour.cover ? <img className="tv-img" src={tour.cover.sm ?? tour.cover.lg} alt="" style={{ left: 0, width: "100%" }} /> : null
        ) : !started ? (
          <div className="tv-gate">
            {tour.cover ? <img src={tour.cover.sm ?? tour.cover.lg} alt={`${scene.name}, cover photo`} /> : null}
            <button className="btn btn-primary" onClick={() => setStarted(true)}>
              Open the tour ({tour.bytesSm < 1_000_000 ? `${Math.max(1, Math.round(tour.bytesSm / 1000))} KB` : `${Math.round(tour.bytesSm / 100_000) / 10} MB`})
            </button>
          </div>
        ) : scene.video ? (
          <video className="tv-video" src={scene.video} controls playsInline preload="metadata" />
        ) : src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={src} className="tv-img" src={src} alt={`${scene.name}${isSpin ? `, facing ${Math.round(((yaw % 360) + 360) % 360)}°` : `, photo ${photo + 1} of ${scene.frames.length}`}`}
            draggable={false} style={{ transform: `translateX(${-offset / degPerPx}px)` }} />
        ) : null}

        {started && isSpin && visibleLinks.map((l) => (
          <LinkButton key={l.id} name={names.get(l.targetId)} style={{ left: `calc(50% + ${l.diff / degPerPx}px)` }}
            onGo={() => openScene(l.targetId)} onRemove={edit ? () => edit.onUnlink(l.id) : undefined} />
        ))}
        {started && !isSpin && visibleLinks.length ? (
          <div className="tv-link-row">
            {visibleLinks.map((l) => (
              <LinkButton key={l.id} name={names.get(l.targetId)} onGo={() => openScene(l.targetId)} onRemove={edit ? () => edit.onUnlink(l.id) : undefined} />
            ))}
          </div>
        ) : null}

        {started && scene.three?.splat ? (
          <button ref={btn3d} className="tv-3d" onPointerDown={(e) => e.stopPropagation()} onClick={() => setShow3d(true)}>
            <Cube size={18} /> View in 3D{scene.three.bytes ? <small>{(scene.three.bytes / 1_000_000).toFixed(1)} MB</small> : null}
          </button>
        ) : null}

        <div className="tv-top">
          <span className="tv-room">{scene.name}{!isSpin && scene.frames.length > 1 ? ` · ${photo + 1}/${scene.frames.length}` : ""}
            {sampleScenes?.includes(scene.id) ? <small className="tv-sample">{L.sample}</small> : null}</span>
          <span className="row" style={{ gap: 6 }}>
            <button className="tv-btn" onPointerDown={(e) => e.stopPropagation()} onClick={() => setHd((h) => !h)} aria-pressed={hd} title="Picture quality">{hd ? "HD" : "Lite"}</button>
            <button className="tv-btn" onPointerDown={(e) => e.stopPropagation()} onClick={fullscreen} aria-label="Full screen"><Expand size={16} /></button>
          </span>
        </div>

        {started && (isSpin || scene.frames.length > 1) ? (
          <>
            <button className="tv-arrow left" onPointerDown={(e) => e.stopPropagation()} onClick={() => step(-1)} aria-label={isSpin ? "Turn left" : "Previous photo"}><ChevronLeft size={22} /></button>
            <button className="tv-arrow right" onPointerDown={(e) => e.stopPropagation()} onClick={() => step(1)} aria-label={isSpin ? "Turn right" : "Next photo"}><ChevronRight size={22} /></button>
          </>
        ) : null}

        {loading ? <div className="tv-progress" aria-hidden="true"><span style={{ width: `${(loaded / scene.frames.length) * 100}%` }} /></div> : null}

        {isSpin && started ? (
          <div className="tv-bottom">
            <button className={`tv-btn ${gyro ? "on" : ""}`} onPointerDown={(e) => e.stopPropagation()} onClick={toggleGyro}>
              {gyro ? L.stopLook : <><Move size={16} /> {L.look}</>}
            </button>
            <span className="tv-hint">{gyro ? "Turn your phone" : L.drag}</span>
          </div>
        ) : null}
      </div>

      <nav className="tv-rooms" aria-label="Rooms">
        {scenes.map((s) => (
          <button key={s.id} className="choice" aria-pressed={s.id === scene.id} onClick={() => openScene(s.id)}>{s.name}</button>
        ))}
      </nav>

      {show3d && scene.three ? <Splat3DViewer roomName={scene.name} three={scene.three} onClose={() => { setShow3d(false); setTimeout(() => btn3d.current?.focus(), 0); }} /> : null}

      {edit ? (
        <EditPanel scene={scene} scenes={scenes} yaw={yaw} isSpin={isSpin} isCover={isCover} frameSeq={frame?.seq ?? null}
          linkTarget={linkTarget} setLinkTarget={setLinkTarget} edit={edit} />
      ) : null}
    </div>
  );
}

// The arrow that walks into another room (with a remove cross in review mode).
function LinkButton({ name, style, onGo, onRemove }: { name?: string; style?: React.CSSProperties; onGo: () => void; onRemove?: () => void }) {
  return (
    <button className="tv-link" style={style} onPointerDown={(e) => e.stopPropagation()} onClick={onGo}>
      → {name}
      {onRemove ? (
        <span className="tv-unlink" role="button" aria-label={`Remove the arrow to ${name}`} onClick={(e) => { e.stopPropagation(); onRemove(); }}><Close size={14} /></span>
      ) : null}
    </button>
  );
}

function EditPanel({ scene, scenes, yaw, isSpin, isCover, frameSeq, linkTarget, setLinkTarget, edit }: {
  scene: TourScene; scenes: TourScene[]; yaw: number; isSpin: boolean; isCover: boolean; frameSeq: number | null;
  linkTarget: number | ""; setLinkTarget: (v: number | "") => void; edit: TourEdit;
}) {
  const others = scenes.filter((s) => s.id !== scene.id);
  return (
    <div className="card card-pad stack" style={{ marginTop: 10 }}>
      <b>Arrows in {scene.name}</b>
      <p className="small muted" style={{ margin: 0 }}>
        {isSpin ? "Turn to face a doorway, pick the room behind it, and place the arrow." : "Pick a room to link to from here."}
      </p>
      <div className="row" style={{ flexWrap: "nowrap" }}>
        <select className="select" value={linkTarget} onChange={(e) => setLinkTarget(e.target.value ? Number(e.target.value) : "")} aria-label="Room to link to">
          <option value="">Link to…</option>
          {others.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <button className="btn btn-secondary" disabled={linkTarget === ""} onClick={() => { if (linkTarget !== "") edit.onLink(scene.id, linkTarget, isSpin ? yaw : 0); }}>
          {scene.links.some((l) => l.targetId === linkTarget) ? "Move arrow here" : "Place arrow here"}
        </button>
      </div>
      {scene.three ? <ThreeStatus scene={scene} onRetry={edit.onRetry3d} /> : null}
      {frameSeq !== null ? (
        <button className="btn btn-ghost btn-sm" disabled={isCover} onClick={() => edit.onCover(scene.id, frameSeq)}>
          {isCover ? <><Star size={15} /> This is the cover photo</> : "Use this view as the cover photo"}
        </button>
      ) : null}
    </div>
  );
}

// The owner's view of a room's 3D build: on its way (with the step), ready, or failed (why, and Try again).
function ThreeStatus({ scene, onRetry }: { scene: TourScene; onRetry?: (sceneId: number) => void }) {
  const t = scene.three!;
  if (t.status === "ready") {
    return (
      <div className="three-status ok" role="status">
        <div><b>3D room ready</b> {t.partial ? "Partial: clearest near where you walked." : "Renters can tap View in 3D."}</div>
        {onRetry ? <button className="btn btn-ghost btn-sm" onClick={() => onRetry(scene.id)}>Build again</button> : null}
      </div>
    );
  }
  if (t.status === "failed") {
    return (
      <div className="three-status bad" role="status">
        <div><b>3D room didn&apos;t work</b> {t.reason} {t.splat ? "Renters still see your earlier 3D model." : "The video tour still works."}</div>
        {onRetry ? <button className="btn btn-ghost btn-sm" onClick={() => onRetry(scene.id)}>Try 3D again</button> : null}
      </div>
    );
  }
  return (
    <div className="three-status busy" role="status">
      <span className="three-spinner" aria-hidden="true" />
      <div>
        <b>{t.splat ? "Rebuilding the 3D room…" : "Building the 3D room…"}</b> {t.status === "queued" ? (t.step ?? "Waiting for the graphics card") : t.step}{" "}
        {t.splat ? "The earlier model stays visible until the new one is ready." : "This can take 10 minutes; you can leave this page."}
      </div>
    </div>
  );
}
