"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { coach, scorePractice, type CoachState, type MotionSample, type PracticeResult } from "@/lib/capture/coach";
import { CameraError, checkFrame, openCamera, simulatorStream, stopStream } from "@/lib/client/camera";
import { askMotionPermission, keepAwake, watchCoachSensors } from "@/lib/client/sensors";
import { CoachMeter } from "@/components/capture/CoachMeter";

const SECONDS = 15;
const TICK_MS = 250;
const IDLE: CoachState = { pace: "unknown", turnDegPerSec: null, shake: null, upright: "unknown", meter: 0, tip: null };

// Dev-only simulator: a scripted walk so the practice can be tested on a computer.
// 0–5 s good pace, 5–8 s too fast, 8–10 s phone sideways, then good again.
function simulatedSample(t0: number, now: number): MotionSample {
  const s = (now - t0) / 1000;
  const rate = s >= 5 && s < 8 ? 60 : 14;
  return { t: now, heading: (rate * s) % 360, beta: 88, gamma: s >= 8 && s < 11 ? 82 : 3, shake: s >= 5 && s < 8 ? 3.2 : 0.9 };
}

// A 15-second dry run with the camera and the live coach. Nothing is recorded, uploaded or saved.
export function Practice({ simulate }: { simulate: boolean }) {
  const [phase, setPhase] = useState<"intro" | "count" | "run" | "done">("intro");
  const [count, setCount] = useState(3);
  const [left, setLeft] = useState(SECONDS);
  const [state, setState] = useState<CoachState>(IDLE);
  const [result, setResult] = useState<PracticeResult | null>(null);
  const [error, setError] = useState("");
  const [noSensors, setNoSensors] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const scratch = useRef<HTMLCanvasElement | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const cleanups = useRef<(() => void)[]>([]);

  const stopAll = () => {
    cleanups.current.forEach((f) => f());
    cleanups.current = [];
    stopStream(stream.current);
    stream.current = null;
  };
  useEffect(() => stopAll, []);

  async function start() {
    setError("");
    setResult(null);
    setNoSensors(false);
    if (!simulate) await askMotionPermission(); // iPhones ask inside the tap
    try {
      if (simulate) {
        const sim = simulatorStream({ heading: 0, dim: false });
        stream.current = sim.stream;
        cleanups.current.push(sim.stop);
      } else {
        stream.current = await openCamera();
      }
    } catch (e) {
      setError(e instanceof CameraError ? e.message : "We couldn't open the camera. Allow camera access for this site and try again.");
      return;
    }
    if (video.current) {
      video.current.srcObject = stream.current;
      await video.current.play().catch(() => {});
    }
    const release = await keepAwake();
    cleanups.current.push(release);
    setPhase("count");
    for (let n = 3; n > 0; n--) {
      setCount(n);
      await new Promise((r) => setTimeout(r, 800));
    }
    run();
  }

  function run() {
    setPhase("run");
    const samples: MotionSample[] = [];
    const states: { pace: CoachState["pace"]; upright: CoachState["upright"]; dark: boolean }[] = [];
    const t0 = performance.now();
    if (!simulate) cleanups.current.push(watchCoachSensors((s) => { samples.push(s); if (samples.length > 400) samples.splice(0, 100); }));
    scratch.current ??= document.createElement("canvas");
    const timer = setInterval(() => {
      const now = performance.now();
      if (simulate) samples.push(simulatedSample(t0, now));
      const s = coach(samples, now);
      const q = video.current ? checkFrame(video.current, scratch.current!) : null;
      states.push({ pace: s.pace, upright: s.upright, dark: !!q?.issues.includes("dark") });
      setState(s);
      const secs = (now - t0) / 1000;
      setLeft(Math.max(0, Math.ceil(SECONDS - secs)));
      if (secs > 2 && !samples.length) setNoSensors(true);
      if (secs >= SECONDS) {
        clearInterval(timer);
        stopAll();
        setResult(scorePractice(states, SECONDS));
        setPhase("done");
      }
    }, TICK_MS);
    cleanups.current.push(() => clearInterval(timer));
  }

  const headline = { ready: "You're ready to shoot", almost: "Nearly there", practise: "Have another go" } as const;

  return (
    <div className="stack">
      {simulate ? <div className="banner banner-dev">Simulator (dev only): a scripted walk with a fast patch and a sideways patch.</div> : null}
      {error ? <div className="banner banner-warn" role="alert">{error}</div> : null}

      <div className={`practice-stage ${phase === "intro" || phase === "done" ? "hidden" : ""}`}>
        <video ref={video} playsInline muted autoPlay aria-label="Camera preview" />
        {phase === "count" ? <div className="practice-count" aria-live="assertive">{count}</div> : null}
        {phase === "run" ? (
          <>
            <div className="practice-timer" aria-live="off">{left}s</div>
            <div className="practice-coach"><CoachMeter state={state} dark /></div>
          </>
        ) : null}
      </div>
      {noSensors && phase === "run" ? <p className="small muted" style={{ margin: 0 }}>This device has no motion sensors, so only the light is checked. Open this page on your phone to practise your pace.</p> : null}

      {phase === "intro" ? (
        <div className="card card-pad stack">
          <p style={{ margin: 0 }}>Walk slowly along one wall of the room you&apos;re in, phone upright at chest height, for 15 seconds. The meter shows your pace live; the needle should stay in the green.</p>
          <p className="small muted" style={{ margin: 0 }}>Nothing is recorded or uploaded. This is just practice.</p>
          <button className="btn btn-primary btn-lg btn-block" onClick={start}>Start the 15-second practice</button>
        </div>
      ) : null}

      {phase === "done" && result ? (
        <div className="card card-pad stack practice-result" role="status">
          <h2 style={{ margin: 0 }}>{headline[result.verdict]}</h2>
          <dl className="practice-bars">
            <div><dt>Good pace</dt><dd><span style={{ width: `${result.goodPacePct}%` }} className="bar-good" />{result.goodPacePct}%</dd></div>
            <div><dt>Too fast</dt><dd><span style={{ width: `${result.fastPct}%` }} className="bar-bad" />{result.fastPct}%</dd></div>
            <div><dt>Upright</dt><dd><span style={{ width: `${result.uprightPct}%` }} className="bar-good" />{result.uprightPct}%</dd></div>
            <div><dt>Too dark</dt><dd><span style={{ width: `${result.darkPct}%` }} className="bar-bad" />{result.darkPct}%</dd></div>
          </dl>
          {result.tips.length ? (
            <ul className="practice-tips">{result.tips.map((t) => <li key={t}>{t}</li>)}</ul>
          ) : (
            <p style={{ margin: 0 }}>Smooth, upright and well lit. That&apos;s exactly what makes a clear tour.</p>
          )}
          <div className="row">
            <button className="btn btn-ghost" onClick={start}>Try again</button>
            <Link href="/owner" className="btn btn-primary">Start shooting my home</Link>
          </div>
        </div>
      ) : null}
    </div>
  );
}
