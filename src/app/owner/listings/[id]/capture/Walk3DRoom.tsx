"use client";
import { useEffect, useRef, useState } from "react";
import { Check, Close, Sparkle } from "@/components/Icons";
import { ROOM_PROMPTS, type RoomType } from "@/lib/capture/rooms";
import { CameraError, cameraSettings, checkFrame, holdColours, inspectVideoFile, openCamera, recorderMime, simulatorStream, stopStream, walkBitrate, type SimControls } from "@/lib/client/camera";
import { keepAwake, speak, watchCoachSensors } from "@/lib/client/sensors";
import { coach, type CoachState, type MotionSample } from "@/lib/capture/coach";
import {
  alignment, cameraCheck, coverageSlices, galleryReport, judgePass, MAX_SECONDS, PASS_ORDER, PASSES, shouldAutoStop, summarizePass,
  type Alignment, type CameraCheck, type PassKey, type PassReport, type PassTick, type PassVerdict,
} from "@/lib/capture/walk3d";
import { CoachMeter } from "@/components/capture/CoachMeter";
import { CoverageRing, LevelBubble, PassFigure } from "@/components/capture/Walk3DParts";
import type { CapturedShot } from "./CameraRoom";

type Props = {
  room: { id: number; name: string; type: RoomType };
  passesDone: string[];
  simulate: boolean;
  voice: boolean;
  onShot: (shot: CapturedShot) => void;
  onClose: (done: boolean) => void;
};

type Stage = "setup" | "pose" | "count" | "rec" | "review";
type Take = { blob: Blob; mime: string; url: string; report: PassReport; verdict: PassVerdict; gallery?: { capturedAt: string; width: number; height: number } };

const HOLD_MS = 1000; // aligned this long before the countdown starts

// The guided 3D walkthrough for one room: camera check → waist pass → check → chest pass → check.
// Each pass: line the phone up (level bubble), 3-2-1, walk slowly along the walls, then "good shot" or "retake".
export function Walk3DRoom({ room, passesDone, simulate, voice, onShot, onClose }: Props) {
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const scratch = useRef<HTMLCanvasElement | null>(null);
  const sim = useRef<SimControls & { beta: number; gamma: number; fast: boolean; sideways: boolean }>({ heading: 0, dim: false, beta: 62, gamma: 16, fast: false, sideways: false });
  const simStop = useRef<(() => void) | null>(null);
  const samples = useRef<MotionSample[]>([]);
  const recorder = useRef<MediaRecorder | null>(null);
  const ticks = useRef<PassTick[]>([]);

  const firstPass = (PASS_ORDER.find((p) => !passesDone.includes(p)) ?? "waist") as PassKey;
  const [pass, setPass] = useState<PassKey>(firstPass);
  const [stage, setStage] = useState<Stage>("setup");
  const [error, setError] = useState("");
  const [cam, setCam] = useState<CameraCheck | null>(null);
  const [align, setAlign] = useState<Alignment>({ state: "unknown", tip: null, x: 0, y: 0 });
  const [noSensors, setNoSensors] = useState(false);
  const [count, setCount] = useState(3);
  const [secs, setSecs] = useState(0);
  const [cover, setCover] = useState<{ set: Set<number>; pct: number; heading: number | null }>({ set: new Set(), pct: 0, heading: null });
  const [coachState, setCoachState] = useState<CoachState | null>(null);
  const [hint, setHint] = useState("");
  const [take, setTake] = useState<Take | null>(null);
  const [checking, setChecking] = useState(false);
  const [galleryError, setGalleryError] = useState("");
  const galleryInput = useRef<HTMLInputElement>(null);
  const [simUi, setSimUi] = useState({ fast: false, sideways: false, dim: false });
  const guide = PASSES[pass];
  // Re-shooting a finished room ("Shoot more") goes through both passes again.
  const reshootAll = PASS_ORDER.every((p) => passesDone.includes(p));
  const nextPass = PASS_ORDER.slice(PASS_ORDER.indexOf(pass) + 1).find((p) => reshootAll || !passesDone.includes(p)) ?? null;
  const onShotRef = useRef(onShot);
  onShotRef.current = onShot;
  const say = (t: string) => { if (voice) speak(t); };

  // Camera (or simulator), screen awake, and the motion sensors for the whole room.
  useEffect(() => {
    let release = () => {};
    let cancelled = false;
    let stopSensors = () => {};
    (async () => {
      try {
        let s: MediaStream;
        if (simulate) {
          const c = simulatorStream(sim.current);
          simStop.current = c.stop;
          s = c.stream;
        } else s = await openCamera();
        if (cancelled) return stopStream(s);
        stream.current = s;
        if (video.current) {
          video.current.srcObject = s;
          await video.current.play().catch(() => {});
        }
        setCam(cameraCheck(cameraSettings(s)));
        release = await keepAwake();
        if (!simulate) {
          stopSensors = watchCoachSensors((x) => {
            samples.current.push(x);
            if (samples.current.length > 600) samples.current.splice(0, 200);
          });
        }
        say(`${room.name}. Two short walks: first at your waist, then at your chest.`);
      } catch (err) {
        setError(err instanceof CameraError ? err.message : "The camera couldn't start. Please try again.");
      }
    })();
    return () => {
      cancelled = true;
      release();
      stopSensors();
      simStop.current?.();
      stopStream(stream.current);
      if (recorder.current?.state === "recording") recorder.current.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The simulator has no sensors: it makes believable readings. While lining up it drifts into place,
  // while recording it walks round the room at about 14°/s (or too fast / sideways, from the dev buttons).
  useEffect(() => {
    if (!simulate) return;
    let last = performance.now();
    const id = setInterval(() => {
      const s = sim.current;
      const now = performance.now();
      const dt = Math.min(2, (now - last) / 1000); // by elapsed time, so throttled timers still walk at the same speed
      last = now;
      if (stage === "pose") {
        s.beta += (PASSES[pass].pitchTarget - s.beta) * 0.12;
        s.gamma += (2 - s.gamma) * 0.12;
      }
      if (stage === "rec") s.heading += (s.fast ? 60 : 14) * dt;
      samples.current.push({
        t: now, heading: ((s.heading % 360) + 360) % 360, beta: s.beta,
        gamma: s.sideways ? 82 : s.gamma, shake: stage === "rec" ? (s.fast ? 3.2 : 0.9) : 0.1,
      });
      if (samples.current.length > 600) samples.current.splice(0, 200);
    }, 100);
    return () => clearInterval(id);
  }, [simulate, stage, pass]);

  // Lining up: show the bubble; once level and at the right tilt for 1 s, count down.
  useEffect(() => {
    if (stage !== "pose") return;
    let okSince: number | null = null;
    const started = performance.now();
    let lastTip = "";
    const id = setInterval(() => {
      const last = samples.current.at(-1);
      const a = alignment(last?.beta ?? null, last?.gamma ?? null, pass);
      setAlign(a);
      if (a.state === "unknown") {
        if (performance.now() - started > 2500) setNoSensors(true);
        return;
      }
      if (a.tip && a.tip !== lastTip) say(a.tip);
      lastTip = a.tip ?? "";
      if (a.state === "ok") {
        okSince ??= performance.now();
        if (performance.now() - okSince >= HOLD_MS) setStage("count");
      } else okSince = null;
    }, 150);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, pass]);

  // 3, 2, 1, then record.
  useEffect(() => {
    if (stage !== "count") return;
    setCount(3);
    say("3, 2, 1. Walk slowly along the walls.");
    let n = 3;
    const id = setInterval(() => {
      n -= 1;
      if (n <= 0) {
        clearInterval(id);
        startRecording();
      } else setCount(n);
    }, 800);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage]);

  function startRecording() {
    const mime = recorderMime();
    if (!stream.current || !mime) {
      setError("This browser can't record video. Go back and choose 360° spins or photos instead.");
      return;
    }
    const rec = new MediaRecorder(stream.current, { mimeType: mime, videoBitsPerSecond: walkBitrate(stream.current) });
    // Steady colours for the whole pass (where the phone allows it), released when the pass ends.
    let release: () => void = () => {};
    void holdColours(stream.current).then((r) => { if (rec.state === "recording") release = r; else r(); });
    const parts: Blob[] = [];
    rec.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
    const started = performance.now();
    rec.onstop = () => {
      release();
      const seconds = (performance.now() - started) / 1000;
      const type = mime.split(";")[0];
      const blob = new Blob(parts, { type });
      const st = cameraSettings(stream.current);
      const shortSide = Math.min(st.width ?? video.current?.videoWidth ?? 0, st.height ?? video.current?.videoHeight ?? 0);
      const report = summarizePass(pass, ticks.current, seconds, shortSide);
      const verdict = judgePass(report, room.type);
      setTake({ blob, mime: type, url: URL.createObjectURL(blob), report, verdict });
      setStage("review");
      say(verdict.good ? "Good shot." : `Let's retake. ${verdict.checks.find((c) => !c.ok)?.fix ?? ""}`);
    };
    ticks.current = [];
    recorder.current = rec;
    rec.start(1000);
    setSecs(0);
    setCover({ set: new Set(), pct: 0, heading: null });
    setStage("rec");
  }

  function stopRecording() {
    if (recorder.current?.state === "recording") recorder.current.stop();
  }

  // While recording: every quarter second, judge pace, upright, tilt and light, and track coverage.
  useEffect(() => {
    if (stage !== "rec") return;
    const t0 = performance.now();
    let lastTip = "";
    const id = setInterval(() => {
      const now = performance.now();
      const c = coach(samples.current, now);
      const last = samples.current.at(-1);
      const a = alignment(last?.beta ?? null, last?.gamma ?? null, pass);
      let dark: boolean | null = null;
      if (video.current) {
        scratch.current ??= document.createElement("canvas");
        const q = checkFrame(video.current, scratch.current);
        dark = q ? q.issues.includes("dark") : null;
      }
      ticks.current.push({
        heading: last?.heading ?? null,
        pace: c.pace,
        upright: c.upright === "unknown" ? null : c.upright === "upright",
        aligned: a.state === "unknown" ? null : !["too_low", "too_high", "sideways"].includes(a.state),
        dark,
      });
      const set = coverageSlices(ticks.current.map((t) => t.heading));
      const pct = Math.round((set.size / 24) * 100);
      const s = (now - t0) / 1000;
      setSecs(Math.floor(s));
      setCover({ set, pct, heading: last?.heading ?? null });
      setCoachState(c.pace === "unknown" && c.upright === "unknown" ? null : c);
      const tip = a.state === "sideways" || a.state === "too_low" || a.state === "too_high" ? a.tip : dark ? "Too dark. Switch on the lights." : c.tip;
      setHint(tip ?? "");
      if (tip && tip !== lastTip) say(tip);
      lastTip = tip ?? "";
      if (shouldAutoStop(s, pct, room.type)) stopRecording();
    }, 250);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, pass]);

  // Free the preview video when it's replaced or the room closes.
  useEffect(() => () => { if (take) URL.revokeObjectURL(take.url); }, [take]);

  function retake() {
    setTake(null);
    setNoSensors(false);
    if (simulate) Object.assign(sim.current, { beta: 62, gamma: 16 });
    setStage("pose");
  }

  // A video the owner already shot, picked from the phone's gallery (Part 17). Checked on the phone first
  // (length, picture size, light); it never counts for the Verified badge.
  async function pickGallery(file: File | undefined) {
    if (!file) return;
    setGalleryError("");
    setChecking(true);
    try {
      const info = await inspectVideoFile(file);
      const report = galleryReport(pass, info);
      setError("");
      setTake({
        blob: file, mime: info.mime, url: URL.createObjectURL(file), report, verdict: judgePass(report, room.type),
        gallery: { capturedAt: new Date(file.lastModified || Date.now()).toISOString(), width: info.width, height: info.height },
      });
      setStage("review");
    } catch (err) {
      setGalleryError(err instanceof CameraError ? err.message : "That video couldn't be opened. Try another one.");
    } finally {
      setChecking(false);
      if (galleryInput.current) galleryInput.current.value = "";
    }
  }

  function keep() {
    if (!take) return;
    const st = take.gallery ? { width: take.gallery.width, height: take.gallery.height } : cameraSettings(stream.current);
    onShotRef.current({
      blob: take.blob, kind: "video", mime: take.mime, seq: PASS_ORDER.indexOf(pass), heading: null, pitch: null,
      quality: take.verdict.score, width: st.width, height: st.height, pass, report: take.report,
      ...(take.gallery ? { source: "gallery" as const, capturedAt: take.gallery.capturedAt } : {}),
    });
    const next = nextPass;
    setTake(null);
    if (next) {
      setPass(next);
      setNoSensors(false);
      if (simulate) Object.assign(sim.current, { beta: 104, gamma: -14 });
      setStage("pose");
      say(`Now the ${PASSES[next].title.toLowerCase()} pass.`);
    } else {
      say("Room done.");
      onClose(true);
    }
  }

  const prompts = ROOM_PROMPTS[room.type] ?? ROOM_PROMPTS.other;
  const galleryPick = (
    <div className="w3-gallery">
      <input ref={galleryInput} type="file" accept="video/mp4,video/quicktime,video/webm,video/*" className="sr-only" id={`gallery-${room.id}`}
        onChange={(e) => void pickGallery(e.target.files?.[0])} disabled={checking} />
      <label htmlFor={`gallery-${room.id}`} className={`btn btn-ghost btn-sm cap-ghost ${checking ? "is-busy" : ""}`}>
        {checking ? "Checking your video…" : `Upload a ${PASSES[pass].title.toLowerCase()} video I already shot`}
      </label>
      <span className="w3-gallery-note">Gallery videos can build the tour and 3D, but don&apos;t get the Verified badge.</span>
      {galleryError ? <span className="w3-gallery-error" role="alert">{galleryError}</span> : null}
    </div>
  );

  return (
    <div className="cap-screen w3" role="dialog" aria-label={`3D walkthrough of ${room.name}`}>
      <div className="cap-top">
        <button className="cap-link" onClick={() => onClose(false)}><Close size={16} /> Close</button>
        <div style={{ textAlign: "center" }}>
          <b>{room.name}</b>
          <div className="cap-sub">{guide.step} · {guide.title}</div>
        </div>
        <div className="w3-steps" aria-label="Passes">
          {PASS_ORDER.map((p) => (
            <span key={p} className={`w3-step ${p === pass ? "on" : passesDone.includes(p) || PASS_ORDER.indexOf(p) < PASS_ORDER.indexOf(pass) ? "done" : ""}`}>{PASSES[p].title.split(" ")[0]}</span>
          ))}
        </div>
      </div>

      <div className="cap-view">
        <video ref={video} playsInline muted autoPlay />
        {error ? (
          <div className="cap-error">
            <p>{error}</p>
            {galleryPick}
            <button className="btn btn-primary" onClick={() => onClose(false)}>Back to rooms</button>
          </div>
        ) : null}

        {!error && stage === "setup" ? (
          <div className="w3-panel w3-in">
            <h2>Shoot it like this</h2>
            <ul className="w3-rules">
              <li><span className={`w3-tick ${cam ? (cam.ok ? "ok" : "bad") : ""}`}>{cam ? (cam.ok ? <Check size={14} /> : "!") : "…"}</span>
                <span><b>Camera: {cam?.label ?? "starting…"}</b>{cam?.issue ? <em> {cam.issue}</em> : <em> We ask your camera for 1080p at 30 fps. Don&apos;t zoom in.</em>}</span></li>
              <li><span className="w3-tick ok">↕</span><span><b>Phone upright</b><em> Portrait, the whole time. Never turn it sideways.</em></span></li>
              <li><span className="w3-tick ok">2×</span><span><b>Two slow walks per room</b><em> First at your waist, then at your chest, along the walls.</em></span></li>
              <li><span className="w3-tick ok"><Sparkle size={14} /></span><span><b>{prompts[0]}</b><em> Ask family to step out. Avoid mirrors.</em></span></li>
            </ul>
            <button className="btn btn-primary btn-block" disabled={!cam} onClick={() => setStage("pose")}>Next: {PASSES[pass].title.toLowerCase()}</button>
            {galleryPick}
          </div>
        ) : null}

        {!error && stage === "pose" ? (
          <div className="w3-panel w3-in">
            <div className="w3-pose">
              <PassFigure pass={pass} />
              <div>
                <span className="w3-kicker">{guide.step}</span>
                <h2>{guide.title}</h2>
                <p>{guide.how}</p>
              </div>
            </div>
            {!noSensors ? (
              <div className="w3-align">
                <LevelBubble a={align} />
                <p className={`w3-align-tip ${align.state === "ok" ? "ok" : ""}`} role="status" aria-live="polite">
                  {align.state === "ok" ? "Perfect. Hold it there…" : align.tip ?? "Hold the phone as shown"}
                </p>
              </div>
            ) : (
              <p className="small">This phone doesn&apos;t share its tilt, so we can&apos;t line it up for you. Hold it as shown, then start.</p>
            )}
            {noSensors ? <button className="btn btn-primary btn-block" onClick={() => setStage("count")}>Start recording</button> : null}
            {galleryPick}
          </div>
        ) : null}

        {stage === "count" ? <div className="w3-count" aria-live="assertive"><span key={count}>{count}</span><p>Walk slowly along the walls</p></div> : null}

        {stage === "rec" ? (
          <>
            {hint ? <div className="cap-hint warn" role="status">{hint}</div> : <div className="cap-hint">Walk slowly along the walls, pointing into the room</div>}
            <div className="cap-rec">● REC {secs}s / {MAX_SECONDS}s</div>
            <div className="w3-hud">
              <CoverageRing filled={cover.set} heading={cover.heading} pct={cover.pct} />
              {coachState ? <CoachMeter state={coachState} dark /> : null}
            </div>
          </>
        ) : null}

        {stage === "review" && take ? (
          <div className="w3-panel w3-in w3-review">
            <div className={`w3-verdict ${take.verdict.good ? "good" : "retake"}`}>
              <span className="w3-verdict-icon" aria-hidden="true">{take.verdict.good ? <Check size={22} /> : "↺"}</span>
              <div>
                <h2>{take.verdict.good ? "Good shot" : "Let's retake this one"}</h2>
                <p>{guide.title} · score {take.verdict.score}/100{take.gallery ? " · from your gallery (no Verified badge)" : ""}</p>
              </div>
            </div>
            <video className="w3-preview" src={take.url} muted playsInline controls preload="metadata" />
            <ul className="w3-checks">
              {take.verdict.checks.map((c) => (
                <li key={c.key} className={c.ok ? "ok" : "bad"}>
                  <span aria-hidden="true">{c.ok ? <Check size={16} /> : <Close size={16} />}</span>
                  <span><b>{c.label}</b>{c.fix ? <em>{c.fix}</em> : null}</span>
                </li>
              ))}
            </ul>
            {take.verdict.good ? (
              <div className="row">
                <button className="btn btn-ghost cap-ghost" onClick={retake}>Retake</button>
                <button className="btn btn-primary" style={{ flex: 1 }} onClick={keep}>{nextPass ? `Next: ${PASSES[nextPass].title.toLowerCase()}` : "Room done"}</button>
              </div>
            ) : (
              <div className="stack" style={{ gap: 8 }}>
                <button className="btn btn-primary btn-block" onClick={retake}>Retake {guide.title.toLowerCase()}</button>
                {take.verdict.canKeep ? <button className="btn btn-ghost btn-sm cap-ghost" onClick={keep}>Use this take anyway</button> : null}
              </div>
            )}
          </div>
        ) : null}
      </div>

      <div className="cap-bottom">
        <div />
        {stage === "rec" ? (
          <button className="shutter rec" onClick={stopRecording} aria-label="Stop recording" />
        ) : (
          <div className="cap-tip">{stage === "pose" ? "Line up the phone" : stage === "count" ? "Get ready" : stage === "review" ? "Check your take" : "Read, then start"}</div>
        )}
        <div className="cap-side">{guide.step}</div>
      </div>

      {simulate ? (
        <div className="sim-panel" aria-label="Simulator controls">
          <b>Simulator (dev only)</b>
          <button onClick={() => { sim.current.fast = !sim.current.fast; setSimUi((u) => ({ ...u, fast: !u.fast })); }}>{simUi.fast ? "Walk slowly" : "Walk too fast"}</button>
          <button onClick={() => { sim.current.sideways = !sim.current.sideways; setSimUi((u) => ({ ...u, sideways: !u.sideways })); }}>{simUi.sideways ? "Upright" : "Turn sideways"}</button>
          <button onClick={() => { sim.current.dim = !sim.current.dim; setSimUi((u) => ({ ...u, dim: !u.dim })); }}>{simUi.dim ? "Lights on" : "Lights off"}</button>
        </div>
      ) : null}
    </div>
  );
}
