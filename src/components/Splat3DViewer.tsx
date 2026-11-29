"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Tour3D } from "@/lib/tours";
import { stepFrom, typicalGap, type Vec3, type Walk } from "@/lib/threeD/walk";
import { reducedMotion } from "@/lib/client/motion";

type Props = { roomName: string; three: Tour3D; onClose: () => void };
type GViewer = import("@mkkellogg/gaussian-splats-3d").Viewer;

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const addv = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
const len = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
const dotv = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
const unit = (a: Vec3): Vec3 => mul(a, 1 / (len(a) || 1));
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
// A direction part-way (k from 0 to 1) from a to b along the shorter arc; turning round about `up` when they point
// almost opposite ways (where the arc isn't defined).
function turnToward(a0: Vec3, b0: Vec3, k: number, up: Vec3): Vec3 {
  const a = unit(a0), b = unit(b0);
  const c = Math.max(-1, Math.min(1, dotv(a, b)));
  const th = Math.acos(c);
  if (th < 1e-4) return b;
  if (Math.PI - th < 0.05) {
    // Rodrigues: rotate a about up by k × 180°.
    const u = unit(up), ang = k * Math.PI, cs = Math.cos(ang), sn = Math.sin(ang);
    return unit(addv(addv(mul(a, cs), mul(cross(u, a), sn)), mul(u, dotv(u, a) * (1 - cs))));
  }
  const s = Math.sin(th);
  return unit(addv(mul(a, Math.sin((1 - k) * th) / s), mul(b, Math.sin(k * th) / s)));
}

// Full-screen 3D room, opened from "View in 3D". The 3D libraries (three.js and the splat viewer, ~700 KB)
// load only now, never with the page. Drag to look around; pinch or scroll to move; Esc or Close to leave.
// With a camera path (walk), spot mode: you stand on filmed spots, turn in place and step between them; scroll zooms.
// Street View-style walking (Part 19): rings on the floor where the owner stood, Forward/Back (↑/↓), and a
// mini-map with "you are here". Every step keeps your heading, and moves stay on the filmed path, where the 3D is sharp.
export function Splat3DViewer({ roomName, three, onClose }: Props) {
  const stage = useRef<HTMLDivElement>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const [state, setState] = useState<{ phase: "loading" | "ready" | "error"; pct: number; msg?: string }>({ phase: "loading", pct: 0 });
  const [nonce, setNonce] = useState(0); // "Reset view" builds the viewer again at the first view
  const [here, setHere] = useState<number | null>(null);
  const [canStep, setCanStep] = useState<{ fwd: boolean; back: boolean }>({ fwd: false, back: false });
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const viewerRef = useRef<GViewer | null>(null);
  const hereRef = useRef<number | null>(null);
  const moving = useRef(false);
  const rings = useRef<(HTMLButtonElement | null)[]>([]);
  const facing = useRef<SVGGElement>(null);
  // The owner's review page refreshes the room every 6 s while a rebuild runs, handing over a new but identical
  // object each time. Only a different model file may restart the view (it used to jump back to the start).
  const model = three.splat;
  const shown = useRef(three);
  if (shown.current.splat !== model) shown.current = three;
  const room = shown.current;
  const walk: Walk | null = room.walk && room.walk.stops.length > 1 ? room.walk : null;
  const gap = walk ? typicalGap(walk) : 1;

  // Where the camera is and which way it looks (world coordinates).
  const pose = useCallback((): { pos: Vec3; dir: Vec3; reach: number } | null => {
    const v = viewerRef.current;
    if (!v?.camera || !v.controls) return null;
    const pos: Vec3 = [v.camera.position.x, v.camera.position.y, v.camera.position.z];
    const t: Vec3 = [v.controls.target.x, v.controls.target.y, v.controls.target.z];
    const d = sub(t, pos);
    return { pos, dir: mul(d, 1 / (len(d) || 1)), reach: len(d) || 1 };
  }, []);

  // Glide to a stop, keeping the heading (reduced motion: jump). A new step takes over from a glide still under
  // way, and a timer finishes any glide the browser stopped drawing (a tab sent to the background mid-step).
  const glide = useRef(0);
  const holdRef = useRef<0 | 1 | -1>(0); // ↑/W or Forward held down: keep walking stop to stop (2026-11-29)
  const sideRef = useRef(0); // -1, 0 or 1: a small step to the left or right of the current stop
  const goTo = useCallback((i: number) => {
    sideRef.current = 0;
    const v = viewerRef.current, now = pose();
    if (!walk || !v?.controls || !now) return;
    const to = walk.stops[i].p;
    const from = now.pos;
    // Arrive facing the way this spot was filmed: the 3D is only sharp in that direction (a spot reached facing
    // elsewhere can show a void). The turn is spread over the glide.
    const face = walk.stops[i].f;
    const set = (p: Vec3, k = 1) => {
      // The viewer may have closed (or loaded a newer model) mid-glide: then this glide simply stops.
      if (viewerRef.current !== v || !v.camera || !v.controls) { glide.current++; return; }
      v.camera.position.set(p[0], p[1], p[2]);
      const t = addv(p, mul(turnToward(now.dir, face, k, walk.up), now.reach));
      v.controls!.target.set(t[0], t[1], t[2]);
      v.controls!.update();
    };
    hereRef.current = i;
    setHere(i);
    const id = ++glide.current;
    if (reducedMotion()) { set(to); return; }
    moving.current = true;
    const ms = Math.min(900, 380 + (len(sub(to, from)) / gap) * 120);
    const t0 = performance.now();
    const finish = () => {
      if (glide.current !== id) return;
      set(to); moving.current = false; glide.current++;
      const hold = holdRef.current; // still held: carry on to the next stop
      if (hold) setTimeout(() => { if (holdRef.current === hold) stepRef.current(hold); }, 0);
    };
    const tick = (t: number) => {
      if (glide.current !== id) return;
      const k = ease(Math.min(1, (t - t0) / ms));
      set(addv(from, mul(sub(to, from), k)), k);
      if (k < 1) requestAnimationFrame(tick); else finish();
    };
    requestAnimationFrame(tick);
    setTimeout(finish, ms + 150);
  }, [walk, gap, pose]);

  const step = useCallback((sign: 1 | -1) => {
    const now = pose();
    if (!walk || !now || moving.current) return; // mid-glide: a held key carries on when the glide ends
    const origin = hereRef.current !== null ? walk.stops[hereRef.current].p : now.pos;
    const next = stepFrom(walk, origin, mul(now.dir, sign), gap * 3);
    if (next !== null) goTo(next);
  }, [walk, gap, pose, goTo]);

  const stepRef = useRef(step);
  stepRef.current = step;

  // A small step sideways (about a third of a stop gap: further shows smears on weak rooms) and back, keeping the heading: more freedom to look past things
  // without leaving the filmed path, where the 3D stays sharp (2026-11-29).
  const nudge = useCallback((sign: 1 | -1) => {
    const v = viewerRef.current, now = pose();
    if (!walk || !v?.camera || !v.controls || !now || hereRef.current === null || moving.current) return;
    const side = Math.max(-1, Math.min(1, sideRef.current + sign));
    if (side === sideRef.current) return;
    sideRef.current = side;
    const u = walk.up, d = now.dir;
    const r: Vec3 = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]];
    const rl = len(r) || 1;
    const to = addv(walk.stops[hereRef.current].p, mul(r, (-side * gap * 0.3) / rl));
    const from = now.pos;
    const put = (p: Vec3) => {
      if (viewerRef.current !== v || !v.camera || !v.controls) return;
      v.camera.position.set(p[0], p[1], p[2]);
      const t = addv(p, mul(d, now.reach));
      v.controls.target.set(t[0], t[1], t[2]);
      v.controls.update();
    };
    if (reducedMotion()) { put(to); return; }
    const id = ++glide.current, t0 = performance.now(), ms = 320;
    moving.current = true;
    const end = () => { if (glide.current === id) { put(to); moving.current = false; glide.current++; } };
    const tick = (t: number) => {
      if (glide.current !== id) return;
      const k = ease(Math.min(1, (t - t0) / ms));
      put(addv(from, mul(sub(to, from), k)));
      if (k < 1) requestAnimationFrame(tick); else end();
    };
    requestAnimationFrame(tick);
    setTimeout(end, ms + 150);
  }, [walk, gap, pose]);
  const nudgeRef = useRef(nudge);
  nudgeRef.current = nudge;

  useEffect(() => {
    let disposed = false;
    let viewer: GViewer | null = null;
    let raf = 0;
    const stageEl = stage.current;
    // Spot mode: the wheel (or a trackpad pinch) narrows or widens the view, between 35° and 80°, without moving.
    let zoomTarget: { fov: number; updateProjectionMatrix(): void } | null = null;
    const onWheel = (e: WheelEvent) => {
      if (!zoomTarget) return;
      e.preventDefault();
      zoomTarget.fov = Math.min(80, Math.max(35, zoomTarget.fov + e.deltaY * 0.03));
      zoomTarget.updateProjectionMatrix();
    };
    const opener = document.activeElement as HTMLElement | null;
    closeBtn.current?.focus();
    // ↑/W and ↓/S walk (hold to keep walking), ←/A and →/D step sideways. Caught before the viewer's own controls,
    // which would slide the camera instead.
    const WALK: Record<string, 1 | -1> = { ArrowUp: 1, w: 1, W: 1, ArrowDown: -1, s: -1, S: -1 };
    const SIDE: Record<string, 1 | -1> = { ArrowLeft: -1, a: -1, A: -1, ArrowRight: 1, d: 1, D: 1 };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseRef.current();
      if (!walk || (e.target as HTMLElement)?.closest?.("input, textarea, select")) return;
      if (e.key in WALK || e.key in SIDE) { e.preventDefault(); e.stopPropagation(); }
      if (e.repeat) return;
      if (e.key in WALK) { holdRef.current = WALK[e.key]; stepRef.current(WALK[e.key]); }
      else if (e.key in SIDE) nudgeRef.current(SIDE[e.key]);
    };
    const onKeyUp = (e: KeyboardEvent) => { if (e.key in WALK && holdRef.current === WALK[e.key]) holdRef.current = 0; };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("keyup", onKeyUp, true);

    (async () => {
      try {
        if (!room.splat) throw new Error("This room has no 3D model yet.");
        const G = await import("@mkkellogg/gaussian-splats-3d");
        const THREE = walk ? await import("three") : null;
        if (disposed || !stage.current) return;
        const v = room.view;
        const start = walk ? walk.stops[walk.start] : null;
        // Walking starts standing on a stop, facing the first view's way.
        const startPos = start ? start.p : v?.position ?? [0, 0, 0.01];
        const lookDir: Vec3 = v ? (sub(v.lookAt as Vec3, v.position as Vec3)) : [0, 0, 1];
        const created = new G.Viewer({
          rootElement: stage.current,
          cameraUp: v?.up ?? [0, -1, 0],
          initialCameraPosition: startPos,
          initialCameraLookAt: start ? addv(start.p, lookDir) : v?.lookAt ?? [0, 0, 1],
          sharedMemoryForWorkers: false, // works without special cross-origin headers
          // Smoother edges on computers; phones skip it for speed (Part 19).
          antialiased: window.matchMedia?.("(pointer: fine)").matches ?? false,
          sphericalHarmonicsDegree: 0, // lighter on phones
        });
        viewer = created;
        viewerRef.current = created;
        // Loaded in one go (rooms are ~1 MB): the library's progressive mode refuses our streamed responses,
        // and some of its errors never reach this promise, so a 60 s limit turns a stuck load into a clear message.
        const loading = created.addSplatScene(room.splat, {
          format: /\.ksplat$/.test(room.splat) ? G.SceneFormat.KSplat : G.SceneFormat.Splat, // the smaller packed file when ready
          showLoadingUI: false,
          progressiveLoad: false,
          splatAlphaRemovalThreshold: 5,
          onProgress: (pct) => { if (!disposed) setState((s) => (s.phase === "loading" ? { ...s, pct: Math.round(pct) } : s)); },
        });
        let timer: ReturnType<typeof setTimeout> | undefined;
        const limit = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("The 3D room took too long to load. Check your connection and try again.")), 60_000); });
        try { await Promise.race([loading, limit]); } finally { clearTimeout(timer); }
        if (disposed) return;
        created.start();
        // Nothing real sits right against a phone filming a room: anything nearer than a third of a step is a stray
        // smear left by training, so the camera doesn't draw it (Part 19).
        if (walk && created.camera) {
          created.camera.near = Math.max(created.camera.near, gap * 0.35);
          created.camera.updateProjectionMatrix();
        }
        // Spot mode (Part 19, like Street View): you stand where the phone stood and turn in place; moving happens
        // only stop to stop. The 3D is sharp at the filmed spots and smeared between them, so free flying is off.
        const c = created.controls;
        if (walk && c && created.camera) {
          c.enableZoom = false; // the wheel narrows the view instead (below), it never moves you
          c.enablePan = false;
          c.rotateSpeed = -0.4; // drag the room, not the camera, and gently
          c.enableDamping = true; // turning eases to a stop instead of halting dead (2026-11-29)
          c.dampingFactor = 0.12;
          const p = created.camera.position, t = c.target;
          const d: Vec3 = sub([t.x, t.y, t.z], [p.x, p.y, p.z]);
          const k = (gap * 0.02) / (len(d) || 1); // turn about a point just in front of the eye
          c.target.set(p.x + d[0] * k, p.y + d[1] * k, p.z + d[2] * k);
          c.update();
          zoomTarget = created.camera;
          stageEl?.addEventListener("wheel", onWheel, { passive: false });
        }
        setState({ phase: "ready", pct: 100 });
        if (walk && THREE) {
          hereRef.current = walk.start;
          setHere(walk.start);
          raf = requestAnimationFrame(function frame() {
            placeRings(THREE);
            raf = requestAnimationFrame(frame);
          });
        }
      } catch (err) {
        if (!disposed) setState({ phase: "error", pct: 0, msg: (err as Error).message || "The 3D room couldn't load." });
      }
    })();

    // Every frame: put a ring on the floor under each nearby stop in view, turn the mini-map's facing wedge, and
    // work out whether Forward/Back lead anywhere. Plain DOM writes (no React render per frame).
    let lastCan = "";
    function placeRings(THREE: typeof import("three")) {
      const v = viewerRef.current, now = pose(), box = stage.current?.getBoundingClientRect();
      if (!walk || !v?.camera || !now || !box) return;
      const p = new THREE.Vector3();
      const flat = (a: Vec3): Vec3 => sub(a, mul(walk.up, dotv(a, walk.up)));
      const look = flat(now.dir);
      walk.stops.forEach((s, i) => {
        const el = rings.current[i];
        if (!el) return;
        // Measured along the floor from where you stand: stop heights wander (waist and chest passes, and drift in
        // the reconstruction), so each ring is hung below YOUR eye height, not the stop's.
        const h = flat(sub(s.p, now.pos));
        const d = len(h);
        if (i === hereRef.current || d > gap * 3.4 || d < gap * 0.3 || dotv(h, look) <= 0) { el.style.display = "none"; return; }
        // On the floor about 1 m down (≈ 2.2 stop gaps), but never steeper than about 14° below the horizon, so
        // nearby rings stay in view like Street View's arrows: nearer ones lower on the screen.
        const f = addv(addv(now.pos, h), mul(walk.up, -Math.min(gap * 2.2, d * 0.25)));
        p.set(f[0], f[1], f[2]).project(v.camera);
        if (p.z > 1 || Math.abs(p.x) > 1.05 || Math.abs(p.y) > 1.05) { el.style.display = "none"; return; }
        const size = Math.max(34, Math.min(96, (110 * gap) / d));
        el.style.display = "block";
        el.style.width = el.style.height = `${size}px`;
        el.style.transform = `translate(${((p.x + 1) / 2) * box.width - size / 2}px, ${((1 - p.y) / 2) * box.height - size / 2}px)`;
      });
      if (facing.current) {
        const mx = dotv(now.dir, walk.ax), my = dotv(now.dir, walk.ay);
        if (Math.hypot(mx, my) > 0.05) facing.current.style.transform = `rotate(${(Math.atan2(my, mx) * 180) / Math.PI}deg)`;
      }
      const origin = hereRef.current !== null ? walk.stops[hereRef.current].p : now.pos;
      const can = { fwd: stepFrom(walk, origin, now.dir, gap * 3) !== null, back: stepFrom(walk, origin, mul(now.dir, -1), gap * 3) !== null };
      const key = `${can.fwd}${can.back}`;
      if (key !== lastCan) { lastCan = key; setCanStep(can); }
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("keyup", onKeyUp, true);
      holdRef.current = 0;
      stageEl?.removeEventListener("wheel", onWheel);
      viewerRef.current = null;
      glide.current++; // stop any glide still under way
      void viewer?.dispose().catch(() => {});
      opener?.focus?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model, nonce]);

  const mb = three.bytes ? (three.bytes / 1_000_000).toFixed(1) : null;
  const ready = state.phase === "ready";
  const cur = walk && here !== null ? walk.stops[here] : null;
  return (
    <div className="s3d" role="dialog" aria-modal="true" aria-label={`${roomName} in 3D`}>
      <div ref={stage} className="s3d-stage" />
      {walk && ready ? (
        <div className="s3d-rings">
          {walk.stops.map((_, i) => (
            <button key={i} ref={(el) => { rings.current[i] = el; }} type="button" className="s3d-ring" tabIndex={-1}
              aria-label={`Walk to spot ${i + 1}`} onClick={() => goTo(i)} style={{ display: "none" }} />
          ))}
        </div>
      ) : null}
      <div className="s3d-top">
        <div>
          <b>{roomName} · 3D</b>
          <span>{three.partial ? "Partial 3D: clearest near where the owner walked" : walk ? "Tap a ring on the floor to walk" : "Drag to look around, pinch to move"}</span>
        </div>
        <span className="row" style={{ gap: 8 }}>
          {ready ? <button type="button" className="s3d-close" onClick={() => { setState({ phase: "loading", pct: 0 }); setHere(null); setNonce((n) => n + 1); }}>Reset view</button> : null}
          <button ref={closeBtn} type="button" className="s3d-close" onClick={onClose}>✕ Close</button>
        </span>
      </div>
      {state.phase === "loading" ? (
        <div className="s3d-loading" role="status" aria-live="polite">
          <div className="s3d-bar"><span style={{ width: `${state.pct}%` }} /></div>
          <p>Loading the 3D room{mb ? ` (${mb} MB)` : ""}… {state.pct ? `${state.pct}%` : ""}</p>
        </div>
      ) : null}
      {state.phase === "error" ? (
        <div className="s3d-loading" role="alert">
          <p>{state.msg} The photos and video tour still work.</p>
          <button type="button" className="btn btn-primary" onClick={onClose}>Back to the tour</button>
        </div>
      ) : null}
      {ready && walk ? (
        <div className="s3d-walk">
          <svg className="s3d-map" viewBox="0 0 100 100" role="group" aria-label={`Map of the walk: spot ${(here ?? 0) + 1} of ${walk.stops.length}`}>
            <rect x="1" y="1" width="98" height="98" rx="12" className="s3d-map-bg" />
            {walk.stops.map((s, i) => (
              <circle key={i} cx={s.m[0] * 100} cy={s.m[1] * 100} r={i === here ? 0 : 3.2} className="s3d-map-dot"
                role="button" tabIndex={0} aria-label={`Jump to spot ${i + 1}`}
                onClick={() => goTo(i)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); goTo(i); } }} />
            ))}
            {cur ? (
              <g transform={`translate(${cur.m[0] * 100} ${cur.m[1] * 100})`}>
                <g ref={facing}><path d="M0 0 L16 -8 A18 18 0 0 1 16 8 Z" className="s3d-map-cone" /></g>
                <circle r="5" className="s3d-map-you" />
              </g>
            ) : null}
          </svg>
          <div className="s3d-steps">
            <button type="button" className="s3d-step" disabled={!canStep.fwd} aria-keyshortcuts="ArrowUp"
              onPointerDown={() => { holdRef.current = 1; step(1); }} onPointerUp={() => { holdRef.current = 0; }} onPointerLeave={() => { holdRef.current = 0; }} onPointerCancel={() => { holdRef.current = 0; }}
              onClick={(e) => { if (e.detail === 0) step(1); }}>▲ Forward</button>
            <button type="button" className="s3d-step" disabled={!canStep.back} aria-keyshortcuts="ArrowDown"
              onPointerDown={() => { holdRef.current = -1; step(-1); }} onPointerUp={() => { holdRef.current = 0; }} onPointerLeave={() => { holdRef.current = 0; }} onPointerCancel={() => { holdRef.current = 0; }}
              onClick={(e) => { if (e.detail === 0) step(-1); }}>▼ Back</button>
            <span className="row" style={{ gap: 8, flexWrap: "nowrap" }}>
              <button type="button" className="s3d-step s3d-side" onClick={() => nudge(-1)} aria-keyshortcuts="ArrowLeft" aria-label="Step left">◀</button>
              <button type="button" className="s3d-step s3d-side" onClick={() => nudge(1)} aria-keyshortcuts="ArrowRight" aria-label="Step right">▶</button>
            </span>
          </div>
        </div>
      ) : null}
      {ready ? <div className="s3d-hint">{walk ? "Drag to look around · hold ↑ or Forward to walk · ◀ ▶ to step aside · scroll to zoom" : "Drag to look · pinch or scroll to move · two fingers to slide"}</div> : null}
    </div>
  );
}
