"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Close } from "@/components/Icons";
import { ISSUE_TIPS, type Quality } from "@/lib/capture/quality";
import { MODE_TIPS, ROOM_PROMPTS, type CaptureMode, type RoomType } from "@/lib/capture/rooms";
import { MIN_SPIN_FRAMES, SEGMENTS, spinDecision, type HeadingSample } from "@/lib/capture/spin";
import { CameraError, checkFrame, grabShot, inspectVideoFile, openCamera, recorderMime, simulatorStream, stopStream, type SimControls } from "@/lib/client/camera";
import { galleryReport, judgePass } from "@/lib/capture/walk3d";
import { keepAwake, speak, watchCoachSensors, watchOrientation } from "@/lib/client/sensors";
import { coach, type CoachState, type MotionSample } from "@/lib/capture/coach";
import { CoachMeter } from "@/components/capture/CoachMeter";
import { SpinRing } from "./SpinRing";
import type { PassKey, PassReport } from "@/lib/capture/walk3d";

export type CapturedShot = {
  blob: Blob;
  kind: "photo" | "spin_frame" | "video";
  mime: string;
  seq: number;
  heading: number | null;
  pitch: number | null;
  quality: number | null;
  width: number | null;
  height: number | null;
  issues?: string[]; // problems found in this exact photo (dark, bright, blurry)
  pass?: PassKey; // 3D walkthrough: waist or chest
  report?: PassReport; // 3D walkthrough: the phone's check of this take
  source?: "gallery"; // picked from the phone's gallery, not filmed in the app (never counts for Verified)
  capturedAt?: string; // for gallery videos: the file's own date
};

type Props = {
  room: { id: number; name: string; type: RoomType };
  mode: CaptureMode;
  alreadyTaken: number;
  simulate: boolean;
  voice: boolean;
  onShot: (shot: CapturedShot) => void;
  onClose: (done: boolean) => void;
};

const VIDEO_MAX_S = 60;

// Full-screen camera for one room. Spins shoot automatically as the owner turns;
// photos and video use the big round button.
export function CameraRoom({ room, mode, alreadyTaken, simulate, voice, onShot, onClose }: Props) {
  const video = useRef<HTMLVideoElement>(null);
  const scratch = useRef<HTMLCanvasElement | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const sim = useRef<SimControls>({ heading: 0, dim: false });
  const simStop = useRef<(() => void) | null>(null);
  const busy = useRef(false);

  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  const [quality, setQuality] = useState<Quality | null>(null);
  const [hint, setHint] = useState<string>("");
  const [taken, setTaken] = useState(alreadyTaken);
  const [thumbs, setThumbs] = useState<string[]>([]);
  const [rejected, setRejected] = useState<{ shot: CapturedShot; tip: string } | null>(null);
  const [flash, setFlash] = useState(false);

  // Spin state
  const [heading, setHeading] = useState<number | null>(null);
  const [start, setStart] = useState<number | null>(null);
  const [filled, setFilled] = useState<Set<number>>(new Set());
  const [manualSpin, setManualSpin] = useState(false);
  const [stuckOn, setStuckOn] = useState<{ segment: number; since: number } | null>(null);
  const orient = useRef<{ heading: number | null; tilt: number | null }>({ heading: null, tilt: null });
  const samples = useRef<HeadingSample[]>([]);
  const filledRef = useRef(filled);
  filledRef.current = filled;
  const startRef = useRef(start);
  startRef.current = start;

  // Simulator controls (dev only)
  const [simAuto, setSimAuto] = useState(false);
  const [simDim, setSimDim] = useState(false);

  // Video state
  const recorder = useRef<MediaRecorder | null>(null);
  const [recording, setRecording] = useState(0); // seconds, 0 = not recording

  // Live coaching for walkthrough video (Part 10): pace and upright, from the phone's sensors.
  const [coachState, setCoachState] = useState<CoachState | null>(null);

  const prompts = ROOM_PROMPTS[room.type] ?? ROOM_PROMPTS.other;
  // The parent re-renders often (upload progress); keep its callbacks in refs so timers aren't reset.
  const onShotRef = useRef(onShot);
  onShotRef.current = onShot;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // Open the camera (or the simulator) and keep the screen awake.
  useEffect(() => {
    let release = () => {};
    let cancelled = false;
    (async () => {
      try {
        let s: MediaStream;
        if (simulate) {
          const simCam = simulatorStream(sim.current);
          simStop.current = simCam.stop;
          s = simCam.stream;
        } else {
          s = await openCamera();
        }
        if (cancelled) return stopStream(s);
        stream.current = s;
        if (video.current) {
          video.current.srcObject = s;
          await video.current.play().catch(() => {});
        }
        setReady(true);
        release = await keepAwake();
        if (voice) speak(`${room.name}. ${prompts[0]}`);
      } catch (err) {
        setError(err instanceof CameraError ? err.message : "The camera couldn't start. Please try again.");
      }
    })();
    return () => {
      cancelled = true;
      release();
      simStop.current?.();
      stopStream(stream.current);
      recorder.current?.state === "recording" && recorder.current.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Phone orientation for spins. No events within 2.5 s means no gyroscope: tap to shoot instead.
  useEffect(() => {
    if (mode !== "spin" || simulate) return;
    let got = false;
    const stop = watchOrientation((o) => {
      got = true;
      orient.current = o;
    });
    const t = setTimeout(() => { if (!got) setManualSpin(true); }, 2500);
    return () => { stop(); clearTimeout(t); };
  }, [mode, simulate]);

  const keepShot = useCallback((shot: CapturedShot) => {
    onShotRef.current(shot);
    setTaken((n) => n + 1);
    setFlash(true);
    setTimeout(() => setFlash(false), 140);
    if (shot.kind !== "video") setThumbs((t) => [URL.createObjectURL(shot.blob), ...t].slice(0, 8));
  }, []);

  // Takes a photo now. Returns null when the camera isn't ready.
  const takePhoto = useCallback(async (kind: "photo" | "spin_frame", seq: number, h: number | null): Promise<CapturedShot | null> => {
    if (!video.current || busy.current) return null;
    busy.current = true;
    scratch.current ??= document.createElement("canvas");
    try {
      const s = await grabShot(video.current, scratch.current);
      if (!s) return null;
      return {
        blob: s.blob, kind, mime: "image/jpeg", seq, heading: h, pitch: orient.current.tilt,
        quality: s.quality.score, width: s.width, height: s.height, issues: s.quality.issues,
      };
    } finally {
      busy.current = false;
    }
  }, []);

  // The spin loop: about 8 times a second, check aim, speed, steadiness and light; shoot when all are good.
  useEffect(() => {
    if (mode !== "spin" || !ready || manualSpin) return;
    const id = setInterval(async () => {
      if (!video.current) return;
      scratch.current ??= document.createElement("canvas");
      // Simulator (dev only): the heading comes from the on-screen controls.
      if (simulate) {
        sim.current.dim = simDim;
        orient.current = { heading: sim.current.heading, tilt: 90 };
      }
      const o = orient.current;
      if (o.heading === null) return;
      const now = performance.now();
      // Readings from the last 0.4 s, but always at least the previous one: busy or throttled phones
      // may run this loop less often, and steadiness needs two readings to compare.
      const recent = samples.current.filter((s) => now - s.t < 400);
      const prev = samples.current[samples.current.length - 1];
      samples.current = [...(recent.length ? recent : prev ? [prev] : []), { t: now, heading: o.heading }];
      setHeading(o.heading);
      const q = checkFrame(video.current, scratch.current);
      setQuality(q);
      const s0 = startRef.current;
      if (s0 === null) {
        // Begin once the phone is held still and the view is usable.
        if (q && !q.issues.length && samples.current.length > 2 && Math.abs(samples.current[0].heading - o.heading) < 2) {
          setStart(o.heading);
          setHint("");
        } else setHint(q?.issues.length ? ISSUE_TIPS[q.issues[0]] : ISSUE_TIPS.not_steady);
        return;
      }
      const d = spinDecision(o.heading, s0, filledRef.current, samples.current, o.tilt);
      if (d.action === "wait") {
        setHint(d.reason === "aim" || d.reason === "filled" ? "" : ISSUE_TIPS[d.reason]);
        return;
      }
      if (q && q.issues.length) {
        setHint(ISSUE_TIPS[q.issues[0]]);
        setStuckOn((cur) => (cur && cur.segment === d.segment ? cur : { segment: d.segment, since: now }));
        return;
      }
      const shot = await takePhoto("spin_frame", d.segment, o.heading);
      if (!shot) return;
      setFilled((f) => new Set(f).add(d.segment));
      setStuckOn(null);
      setHint("");
      keepShot(shot);
    }, 120);
    return () => clearInterval(id);
  }, [mode, ready, manualSpin, simulate, simDim, takePhoto, keepShot]);

  // Free the thumbnail images when leaving the room (not before: they're still on screen).
  const thumbsRef = useRef(thumbs);
  thumbsRef.current = thumbs;
  useEffect(() => () => thumbsRef.current.forEach((t) => URL.revokeObjectURL(t)), []);

  // Simulated auto-turn behaves like a person: glide about 25°/s to the next empty slice, pause, repeat.
  useEffect(() => {
    if (!simulate || !simAuto || start === null) return;
    let cancelled = false;
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const step = async () => {
      while (!cancelled && filledRef.current.size < SEGMENTS) {
        const s0 = startRef.current ?? 0;
        const next = Array.from({ length: SEGMENTS }, (_, i) => i).find((i) => !filledRef.current.has(i)) ?? 0;
        const target = s0 + next * (360 / SEGMENTS);
        while (!cancelled && Math.abs(target - sim.current.heading) > 1.5) {
          sim.current.heading += Math.sign(target - sim.current.heading) * Math.min(3, Math.abs(target - sim.current.heading));
          await wait(120);
        }
        sim.current.heading = target;
        const before = filledRef.current.size;
        // Hold still until the shot is taken (or 3 s pass).
        for (let t = 0; t < 25 && !cancelled && filledRef.current.size === before; t++) await wait(120);
      }
      setSimAuto(false);
    };
    void step();
    return () => { cancelled = true; };
  }, [simulate, simAuto, start]);

  // When the ring is full, the room is done.
  useEffect(() => {
    if (mode === "spin" && filled.size >= SEGMENTS) {
      if (voice) speak("Room done");
      const t = setTimeout(() => onCloseRef.current(true), 900);
      return () => clearTimeout(t);
    }
  }, [filled, mode, voice]);

  // Live quality hints for photo and video modes.
  useEffect(() => {
    if (mode === "spin" || !ready) return;
    const id = setInterval(() => {
      if (!video.current) return;
      if (simulate) sim.current.dim = simDim;
      scratch.current ??= document.createElement("canvas");
      const q = checkFrame(video.current, scratch.current);
      setQuality(q);
      setHint(q && q.issues.length ? ISSUE_TIPS[q.issues[0]] : "");
    }, 400);
    return () => clearInterval(id);
  }, [mode, ready, simulate, simDim]);

  // Big round button.
  async function shutter() {
    if (mode === "video") return toggleRecording();
    if (mode === "spin") {
      // Tap-to-shoot fallback when the phone has no gyroscope.
      const seq = filledRef.current.size;
      if (seq >= SEGMENTS) return;
      const shot = await takePhoto("spin_frame", seq, null);
      if (!shot) return;
      setFilled((f) => new Set(f).add(seq));
      keepShot(shot);
      return;
    }
    const shot = await takePhoto("photo", taken, null);
    if (!shot) return;
    // Judge the photo actually taken, not the live preview a moment earlier.
    const issue = shot.issues?.[0] as keyof typeof ISSUE_TIPS | undefined;
    if (issue) setRejected({ shot, tip: ISSUE_TIPS[issue] });
    else keepShot(shot);
  }

  // Video mode (Part 17): use a video already in the phone's gallery instead of filming one.
  // Checked on the phone first; a weak one gets the same "take it again / keep anyway" choice as a weak photo.
  const [checkingFile, setCheckingFile] = useState(false);
  async function pickGallery(input: HTMLInputElement) {
    const file = input.files?.[0];
    if (!file) return;
    setCheckingFile(true);
    try {
      const info = await inspectVideoFile(file);
      const verdict = judgePass(galleryReport("chest", info), room.type);
      const shot: CapturedShot = {
        blob: file, kind: "video", mime: info.mime, seq: taken, heading: null, pitch: null, quality: verdict.score,
        width: info.width, height: info.height, source: "gallery", capturedAt: new Date(file.lastModified || Date.now()).toISOString(),
      };
      const firstFix = verdict.checks.find((c) => !c.ok)?.fix;
      if (firstFix) setRejected({ shot, tip: firstFix.replace(/\.$/, "") });
      else keepShot(shot);
    } catch (err) {
      setHint(err instanceof CameraError ? err.message : "That video couldn't be opened. Try another one.");
    } finally {
      setCheckingFile(false);
      input.value = "";
    }
  }

  function toggleRecording() {
    if (recorder.current?.state === "recording") {
      recorder.current.stop();
      return;
    }
    const mime = recorderMime();
    if (!stream.current || !mime) {
      setError("This browser can't record video. Choose 360° spins or photos instead.");
      return;
    }
    const rec = new MediaRecorder(stream.current, { mimeType: mime, videoBitsPerSecond: 2_500_000 });
    const parts: Blob[] = [];
    rec.ondataavailable = (e) => e.data.size && parts.push(e.data);
    const started = Date.now();
    const tick = setInterval(() => {
      const s = Math.floor((Date.now() - started) / 1000) + 1;
      setRecording(s);
      if (s >= VIDEO_MAX_S) rec.stop();
    }, 250);
    rec.onstop = () => {
      clearInterval(tick);
      setRecording(0);
      const blob = new Blob(parts, { type: mime.split(";")[0] });
      if (blob.size) keepShot({ blob, kind: "video", mime: mime.split(";")[0], seq: taken, heading: null, pitch: null, quality: quality?.score ?? null, width: video.current?.videoWidth ?? null, height: video.current?.videoHeight ?? null });
    };
    recorder.current = rec;
    rec.start(1000);
    setRecording(1);
  }

  // After 4 s stuck on one slice (a room that stays dark), offer to keep the view anyway.
  const [stuckLong, setStuckLong] = useState(false);
  useEffect(() => {
    setStuckLong(false);
    if (!stuckOn) return;
    const t = setTimeout(() => setStuckLong(true), Math.max(0, 4000 - (performance.now() - stuckOn.since)));
    return () => clearTimeout(t);
  }, [stuckOn]);

  // Video mode: read the sensors every 300 ms and show the coach meter; speak a new tip once if voice is on.
  useEffect(() => {
    if (mode !== "video" || !ready) return;
    const samples: MotionSample[] = [];
    const t0 = performance.now();
    const stopSensors = simulate ? () => {} : watchCoachSensors((s) => {
      samples.push(s);
      if (samples.length > 400) samples.splice(0, 100);
    });
    let lastTip = "";
    const timer = setInterval(() => {
      const now = performance.now();
      // The simulator has no sensors: pretend to walk slowly and upright.
      if (simulate) samples.push({ t: now, heading: (((now - t0) / 1000) * 14) % 360, beta: 88, gamma: 3, shake: 0.9 });
      const s = coach(samples, now);
      setCoachState(s.pace === "unknown" && s.upright === "unknown" ? null : s);
      if (voice && s.tip && s.tip !== lastTip) speak(s.tip);
      lastTip = s.tip ?? "";
    }, 300);
    return () => {
      clearInterval(timer);
      stopSensors();
    };
  }, [mode, ready, simulate, voice]);

  const needed = mode === "spin" ? MIN_SPIN_FRAMES : 1;
  const canFinish = mode === "spin" ? filled.size >= MIN_SPIN_FRAMES || taken >= MIN_SPIN_FRAMES : taken >= needed;

  return (
    <div className="cap-screen" role="dialog" aria-label={`Shooting ${room.name}`}>
      <div className="cap-top">
        <button className="cap-link" onClick={() => onClose(false)}><Close size={16} /> Close</button>
        <div style={{ textAlign: "center" }}>
          <b>{room.name}</b>
          <div className="cap-sub">{mode === "spin" ? `${filled.size} of ${SEGMENTS} directions` : `${taken} ${mode === "video" ? "video" : "photo"}${taken === 1 ? "" : "s"}`}</div>
        </div>
        <button className="cap-link" onClick={() => onClose(true)} disabled={!canFinish} aria-disabled={!canFinish}>
          Done <Check size={16} />
        </button>
      </div>

      <div className="cap-view">
        <video ref={video} playsInline muted autoPlay />
        {flash ? <div className="cap-flash" /> : null}
        {error ? (
          <div className="cap-error">
            <p>{error}</p>
            {mode !== "spin" ? <p className="small" style={{ opacity: 0.85 }}>No camera on this device? Go back and use <b>Upload</b> on the room to add {mode === "photos" ? "pictures" : "a video"} from your files.</p> : null}
            <button className="btn btn-primary" onClick={() => onClose(false)}>Back to rooms</button>
          </div>
        ) : null}
        {hint && !error ? <div className="cap-hint warn" role="status">{hint}</div> : null}
        {!hint && !error && ready ? <div className="cap-hint">{prompts[taken % prompts.length]}</div> : null}
        {mode === "spin" && ready && !manualSpin ? (
          <div className="cap-ring"><SpinRing filled={filled} heading={heading} start={start} /></div>
        ) : null}
        {mode === "spin" && manualSpin ? (
          <div className="cap-ring"><SpinRing filled={filled} heading={null} start={null} /></div>
        ) : null}
        {recording ? <div className="cap-rec">● REC {recording}s / {VIDEO_MAX_S}s</div> : null}
        {mode === "video" && coachState && !error ? <div className="cap-coach"><CoachMeter state={coachState} dark /></div> : null}

        {rejected ? (
          <div className="cap-sheet">
            <p><b>{rejected.tip}.</b> Take it again?</p>
            <div className="row">
              <button className="btn btn-primary btn-sm" onClick={() => setRejected(null)}>Retake</button>
              <button className="btn btn-ghost btn-sm cap-ghost" onClick={() => { keepShot(rejected.shot); setRejected(null); }}>Keep anyway</button>
            </div>
          </div>
        ) : null}
        {stuckLong && stuckOn && !rejected ? (
          <div className="cap-sheet">
            <p><b>{hint || "Not quite right"}.</b> If it can&apos;t get better, keep this view anyway.</p>
            <button className="btn btn-ghost btn-sm cap-ghost" onClick={async () => {
              const s0 = startRef.current, seg = stuckOn!.segment;
              const shot = await takePhoto("spin_frame", seg, orient.current.heading);
              if (shot && s0 !== null) { setFilled((f) => new Set(f).add(seg)); setStuckOn(null); keepShot(shot); }
            }}>Keep this view</button>
          </div>
        ) : null}
      </div>

      <div className="cap-bottom">
        <div className="cap-thumbs" aria-label="Last shots">
          {thumbs.map((t) => <img key={t} src={t} alt="" />)}
        </div>
        {mode !== "spin" || manualSpin ? (
          <button className={`shutter ${recording ? "rec" : ""}`} onClick={shutter} disabled={!ready || !!error}
            aria-label={mode === "video" ? (recording ? "Stop recording" : "Start recording") : "Take photo"} />
        ) : (
          <div className="cap-tip">{start === null ? "Stand in the middle and hold still" : "Turn slowly on the spot"}</div>
        )}
        {mode === "video" ? (
          <div className="cap-side">
            <input type="file" accept="video/mp4,video/quicktime,video/webm,video/*" className="sr-only" id={`gallery-${room.id}`}
              disabled={checkingFile || !!recording} onChange={(e) => void pickGallery(e.currentTarget)} />
            <label htmlFor={`gallery-${room.id}`} className="btn btn-ghost btn-sm cap-ghost">{checkingFile ? "Checking…" : "From gallery"}</label>
          </div>
        ) : (
          <div className="cap-side">{mode === "spin" && manualSpin ? "Tap, then turn a little right" : MODE_TIPS[mode].split(".")[0]}</div>
        )}
      </div>

      {simulate ? (
        <div className="sim-panel" aria-label="Simulator controls">
          <b>Simulator (dev only)</b>
          {mode === "spin" ? (
            <>
              <button onClick={() => (sim.current.heading -= 24)}>⟲ Turn</button>
              <button onClick={() => (sim.current.heading += 24)}>Turn ⟳</button>
              <button onClick={() => setSimAuto((a) => !a)}>{simAuto ? "Stop auto-turn" : "Auto-turn"}</button>
            </>
          ) : null}
          <button onClick={() => setSimDim((d) => !d)}>{simDim ? "Lights on" : "Lights off"}</button>
        </div>
      ) : null}
    </div>
  );
}
