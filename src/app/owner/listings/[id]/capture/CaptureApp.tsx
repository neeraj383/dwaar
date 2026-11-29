"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, Close } from "@/components/Icons";
import { EXTRA_ROOMS, MODE_TIPS, type CaptureMode, type PlannedRoom, type RoomType } from "@/lib/capture/rooms";
import { UploadQueue, type QueueSummary } from "@/lib/client/uploadQueue";
import { askMotionPermission, deviceSummary, watchLocation, type Fix } from "@/lib/client/sensors";
import { CameraRoom, type CapturedShot } from "./CameraRoom";
import { Walk3DRoom } from "./Walk3DRoom";
import { RoomUpload } from "@/components/capture/RoomUpload";
import { uploadSourceLabel } from "@/lib/client/camera";
import { ShootGuide } from "@/components/capture/ShootGuide";

const GUIDE_SEEN_KEY = "dwaar:guide-seen";

type Scene = { id: number; name: string; type: RoomType; mode: CaptureMode; ready: number; uploading: number; needed: number; done: boolean; thumbMediaId: number | null; passes?: string[] };
export type Status = {
  tourId: number | null; tourStatus: string | null; mode: CaptureMode | null; scenes: Scene[];
  suggestedRooms: PlannedRoom[]; finishedAt: string | null; canFinish: boolean; blockers: string[];
};

type Props = { listingId: number; title: string; initial: Status; simulate: boolean; simulatorAllowed: boolean; hasPin: boolean };

const MODES: { key: CaptureMode; title: string; badge?: string; text: string }[] = [
  { key: "spin", title: "360° room spins", badge: "Best", text: "Stand in the middle of each room and turn slowly. Builds a walk-through tour. About 1 minute a room." },
  { key: "photos", title: "Quick photos", text: "3 to 6 photos a room from the corners. Fastest, works on any phone." },
  { key: "walk3d", title: "3D walkthrough", badge: "New", text: "Two slow walks per room, at waist then chest height. We check each take and ask for a retake if needed. Builds toward a 3D tour." },
  { key: "video", title: "Walkthrough video", text: "A short video of each room, up to 60 seconds." },
];

const mb = (bytes: number) => (bytes / 1024 / 1024).toFixed(bytes > 10 * 1024 * 1024 ? 0 : 1);

// The capture flow: choose how to shoot, check the room list, shoot each room, then send the tour.
export function CaptureApp({ listingId, title, initial, simulate, simulatorAllowed, hasPin }: Props) {
  const [status, setStatus] = useState(initial);
  // A published or failed tour means the next capture is a brand-new tour.
  const fresh = !initial.tourId || initial.tourStatus === "published" || initial.tourStatus === "failed";
  const [phase, setPhase] = useState<"intro" | "rooms" | "overview">(fresh ? "intro" : "overview");
  const [mode, setMode] = useState<CaptureMode>(initial.mode ?? "spin");
  const [planned, setPlanned] = useState<PlannedRoom[]>(initial.suggestedRooms);
  const [newRoom, setNewRoom] = useState("");
  const [shooting, setShooting] = useState<Scene | null>(null);
  const [uploadingTo, setUploadingTo] = useState<Scene | null>(null); // Part 18: upload sheet for one room
  const [queue, setQueue] = useState<QueueSummary>({ pending: 0, bytesLeft: 0, failed: [], perScene: {}, paused: null, active: false, loaded: false });
  const [local, setLocal] = useState<Record<number, number>>({}); // shots taken this visit, per room
  const [localPasses, setLocalPasses] = useState<Record<number, string[]>>({}); // 3D passes kept this visit, per room
  const [voice, setVoice] = useState(false);
  // The 4-tip guide opens by itself before an owner's first shoot (remembered on this phone).
  const [guideOpen, setGuideOpen] = useState(false);
  useEffect(() => {
    try { if (!localStorage.getItem(GUIDE_SEEN_KEY)) setGuideOpen(true); } catch { setGuideOpen(true); }
  }, []);
  const [wifiOnly, setWifiOnly] = useState(false);
  const [fix, setFix] = useState<Fix | null>(null);
  const [geoError, setGeoError] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const uploader = useRef<UploadQueue | null>(null);
  const fixRef = useRef<Fix | null>(null);
  fixRef.current = fix;

  const refresh = useCallback(async () => {
    const res = await fetch(`/api/owner/listings/${listingId}/capture`);
    if (res.ok) setStatus(await res.json());
  }, [listingId]);

  // Start the upload queue (it picks up anything left from an earlier visit) and remember settings.
  useEffect(() => {
    try {
      setVoice(localStorage.getItem("capture.voice") === "1");
      setWifiOnly(localStorage.getItem("capture.wifiOnly") === "1");
    } catch {}
    const q = new UploadQueue(listingId, setQueue);
    uploader.current = q;
    void q.start();
    return () => q.stop();
  }, [listingId]);

  useEffect(() => {
    uploader.current?.setWifiOnly(wifiOnly);
    try { localStorage.setItem("capture.wifiOnly", wifiOnly ? "1" : "0"); } catch {}
  }, [wifiOnly]);
  useEffect(() => {
    try { localStorage.setItem("capture.voice", voice ? "1" : "0"); } catch {}
  }, [voice]);

  // Refresh the room list from the server while files are uploading.
  const lastPending = useRef(queue.pending);
  useEffect(() => {
    if (queue.pending !== lastPending.current) {
      lastPending.current = queue.pending;
      void refresh();
    }
  }, [queue.pending, refresh]);

  // Location for the capture proof, while the capture screen is open.
  useEffect(() => {
    if (simulate) return; // the simulator never earns proof
    return watchLocation((f) => { setFix(f); setGeoError(""); }, setGeoError);
  }, [simulate]);

  async function post(url: string, body: object) {
    const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({ error: "Network problem. Please try again." }));
    if (!res.ok) throw new Error(data.error || "Something went wrong.");
    return data as Status;
  }

  async function startCapture() {
    setError("");
    setBusy(true);
    try {
      const s = await post(`/api/owner/listings/${listingId}/capture`, { mode, rooms: planned });
      setStatus(s);
      setPhase("overview");
      const first = s.scenes.find((x) => !x.done);
      if (first) await openRoom(first);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function addRoom(room: PlannedRoom) {
    setError("");
    try {
      setStatus(await post(`/api/owner/listings/${listingId}/capture`, { mode: status.mode ?? mode, rooms: [room] }));
      setNewRoom("");
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function removeRoom(sceneId: number) {
    const res = await fetch(`/api/owner/listings/${listingId}/capture?sceneId=${sceneId}`, { method: "DELETE" });
    const data = await res.json().catch(() => ({}));
    if (res.ok) setStatus(data);
    else setError(data.error || "Couldn't remove that room.");
  }

  // Opening a room asks for motion sensors (iPhones need this inside a tap).
  async function openRoom(scene: Scene) {
    // Spins and video both use the motion sensors (the ring; the coach meter). iPhones ask inside this tap.
    if ((status.mode ?? mode) !== "photos" && !simulate) await askMotionPermission();
    setShooting(scene);
  }

  // Each kept shot gets its capture proof and goes into the upload queue.
  const onShot = useCallback((scene: Scene, shot: CapturedShot) => {
    const f = fixRef.current;
    void uploader.current?.add({
      listingId, sceneId: scene.id, kind: shot.kind, mime: shot.mime, blob: shot.blob, seq: shot.seq,
      // Gallery videos (Part 17) carry the file's own date and no location, and never count as filmed in the app.
      proof: {
        capturedAt: shot.source === "gallery" && shot.capturedAt ? shot.capturedAt : new Date().toISOString(),
        lat: shot.source === "gallery" ? null : f?.lat ?? null, lng: shot.source === "gallery" ? null : f?.lng ?? null,
        accuracy: shot.source === "gallery" ? null : f?.accuracy ?? null,
        device: simulate ? "Simulator (dev only)" : shot.source === "gallery" ? `${uploadSourceLabel()} · ${deviceSummary()}`.slice(0, 120) : deviceSummary(),
        inApp: !simulate && shot.source !== "gallery",
        heading: shot.heading, pitch: shot.pitch, quality: shot.quality, width: shot.width, height: shot.height,
        ...(shot.pass ? { pass: shot.pass, report: shot.report } : {}),
      },
    });
    setLocal((l) => ({ ...l, [scene.id]: (l[scene.id] ?? 0) + 1 }));
    const pass = shot.pass;
    if (pass) setLocalPasses((p) => ({ ...p, [scene.id]: [...new Set([...(p[scene.id] ?? []), pass])] }));
  }, [listingId, simulate]);

  function closeRoom(done: boolean) {
    const current = shooting;
    setShooting(null);
    void refresh();
    if (done && current) {
      // Go straight to the next room that still needs shooting.
      const next = status.scenes.find((s) => s.id !== current.id && !isDone(s));
      if (next) setTimeout(() => void openRoom(next), 400);
    }
  }

  async function finish(skipUnfinished = false) {
    setError("");
    setBusy(true);
    try {
      setStatus(await post(`/api/owner/listings/${listingId}/capture/finish`, { skipUnfinished }));
    } catch (err) {
      setError((err as Error).message);
      void refresh();
    } finally {
      setBusy(false);
    }
  }

  // A room counts as shot once enough files were taken, even if some are still uploading.
  const isDone = useCallback((s: Scene) => s.ready + (queue.perScene[s.id] ?? 0) >= s.needed || s.done, [queue.perScene]);
  const allShot = status.scenes.length > 0 && status.scenes.every(isDone);
  const extras = useMemo(
    () => EXTRA_ROOMS.filter((r) => !status.scenes.some((s) => s.name.toLowerCase() === r.name.toLowerCase())),
    [status.scenes],
  );
  const onlyStaleUploads = status.blockers.length === 1 && /still uploading/.test(status.blockers[0]) && queue.pending === 0;

  if (status.tourStatus === "processing" || status.tourStatus === "ready") {
    const ready = status.tourStatus === "ready";
    return (
      <div className="form-shell stack">
        <Link href={`/owner/listings/${listingId}`} className="small">← Back to this home</Link>
        <div className="card card-pad stack" style={{ textAlign: "center" }}>
          <h1 style={{ fontSize: "1.4rem" }}>{ready ? "Your tour is ready to check" : "Tour sent. Thank you!"}</h1>
          <p className="muted">
            {ready ? "Walk through it, put arrows on the doorways, then publish." : `We're putting your ${status.scenes.length} rooms together into a tour. You'll be able to check it before renters see it.`}
          </p>
          <Link href={`/owner/listings/${listingId}/tour`} className="btn btn-primary">{ready ? "Review your tour" : "See progress"}</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="form-shell stack">
      <Link href={`/owner/listings/${listingId}`} className="small">← {title}</Link>

      {simulate ? (
        <div className="banner banner-dev">Simulator mode (dev only). Shots are labelled as simulated and can never earn the Verified badge.</div>
      ) : null}
      {!hasPin ? (
        <div className="banner banner-warn">Add your home&apos;s map pin first (Edit details → Location). We use it to confirm the tour was shot at the home.</div>
      ) : null}
      {error ? <div className="banner banner-warn" role="alert">{error}</div> : null}

      {phase === "intro" && (
        <>
          <div>
            <h1 style={{ fontSize: "1.6rem" }}>Shoot your tour</h1>
            <p className="muted">About 10 minutes. No photographer needed. We&apos;ll guide you room by room.</p>
          </div>
          {guideOpen ? (
            <ShootGuide practiseHref="/how-to-shoot/practice" doneLabel="Got it, let's shoot" onDone={() => {
              setGuideOpen(false);
              try { localStorage.setItem(GUIDE_SEEN_KEY, "1"); } catch { /* private mode */ }
            }} />
          ) : (
            <div className="row">
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setGuideOpen(true)}>How to shoot (4 tips)</button>
              <a href="/how-to-shoot/practice" className="btn btn-ghost btn-sm">Practise for 15 s</a>
            </div>
          )}
          <div className="card card-pad stack">
            <h2 style={{ fontSize: "1.05rem", margin: 0 }}>Before you start</h2>
            <ul className="small" style={{ margin: 0, paddingLeft: 20 }}>
              <li>Switch on the lights and open the curtains. Turn the fans off.</li>
              <li>Put away anything private: documents, family photos, valuables.</li>
              <li>Shoot at the home itself. That&apos;s how your tour gets the <b>Verified</b> badge.</li>
            </ul>
          </div>
          <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0 }}>
            <legend className="field" style={{ fontWeight: 600, marginBottom: 6 }}>How would you like to shoot?</legend>
            {MODES.map((m) => (
              <label key={m.key} className={`mode-card ${mode === m.key ? "on" : ""}`}>
                <input type="radio" name="mode" checked={mode === m.key} onChange={() => setMode(m.key)} />
                <span>
                  <b>{m.title}</b> {m.badge ? <span className={`chip ${m.key === "spin" ? "chip-verified" : "chip-brand"}`}>{m.badge}</span> : null}
                  <span className="muted small" style={{ display: "block" }}>{m.text}</span>
                </span>
              </label>
            ))}
          </fieldset>
          <p className="small muted" style={{ margin: 0 }}>
            No camera here, or shooting on another device? Choose <b>Quick photos</b>, <b>Walkthrough video</b> or <b>3D walkthrough</b>,
            then use <b>Upload</b> on each room to add pictures or videos from this computer.
          </p>
          <label className="check"><input type="checkbox" checked={voice} onChange={(e) => setVoice(e.target.checked)} /> <span>Read the tips out loud while I shoot</span></label>
          <button className="btn btn-primary btn-lg btn-block" onClick={() => setPhase("rooms")}>Next: check the rooms</button>
          {simulatorAllowed && !simulate ? (
            <p className="tiny muted">Testing on a computer? <a href="?simulate=1">Use the simulator</a> (dev only).</p>
          ) : null}
        </>
      )}

      {phase === "rooms" && (
        <>
          <div>
            <h1 style={{ fontSize: "1.6rem" }}>Rooms to shoot</h1>
            <p className="muted">Based on your listing. Remove any that don&apos;t apply, or add more.</p>
          </div>
          <ul className="card home-list">
            {planned.map((r, i) => (
              <li key={r.name} className="home-row" style={{ cursor: "default" }}>
                <span className="home-row-main"><b style={{ color: "var(--ink)" }}>{i + 1}. {r.name}</b></span>
                <button className="btn btn-ghost btn-sm" onClick={() => setPlanned(planned.filter((x) => x !== r))} aria-label={`Remove ${r.name}`}>Remove</button>
              </li>
            ))}
          </ul>
          <div className="quick">
            {EXTRA_ROOMS.filter((r) => !planned.some((p) => p.name === r.name)).map((r) => (
              <button key={r.name} type="button" onClick={() => setPlanned([...planned, r])}>+ {r.name}</button>
            ))}
          </div>
          <div className="row" style={{ flexWrap: "nowrap" }}>
            <input className="input" placeholder="Another room, e.g. Servant room" value={newRoom} maxLength={40} onChange={(e) => setNewRoom(e.target.value)} />
            <button className="btn btn-secondary" disabled={newRoom.trim().length < 2} onClick={() => { setPlanned([...planned, { name: newRoom.trim(), type: "other" }]); setNewRoom(""); }}>Add</button>
          </div>
          <div className="banner banner-info small">{MODE_TIPS[mode]}</div>
          <div className="row">
            <button className="btn btn-ghost" onClick={() => setPhase("intro")}>Back</button>
            <button className="btn btn-primary" style={{ flex: 1 }} disabled={busy || !planned.length} onClick={startCapture}>
              {busy ? "Starting…" : `Start shooting (${planned.length} rooms)`}
            </button>
          </div>
        </>
      )}

      {phase === "overview" && (
        <>
          <div>
            <h1 style={{ fontSize: "1.6rem" }}>Your rooms</h1>
            <p className="muted" style={{ margin: 0 }}>
              {status.scenes.filter(isDone).length} of {status.scenes.length} shot · {MODES.find((m) => m.key === status.mode)?.title}
            </p>
          </div>

          {geoError ? <div className="banner banner-warn small">{geoError}</div> : null}

          <ul className="card home-list">
            {status.scenes.map((s) => {
              const pending = queue.perScene[s.id] ?? 0;
              const done = isDone(s);
              return (
                <li key={s.id} className="home-row" style={{ cursor: "default" }}>
                  <span className={`room-dot ${done ? "on" : ""}`} aria-hidden="true">{done ? <Check size={14} /> : null}</span>
                  <span className="home-row-main">
                    <b style={{ color: "var(--ink)" }}>{s.name}</b>
                    <span className="muted small">
                      {s.ready ? `${s.ready} uploaded` : "Not shot yet"}
                      {pending ? ` · ${pending} uploading` : ""}
                      {local[s.id] && !s.ready && !pending ? ` · ${local[s.id]} taken` : ""}
                    </span>
                  </span>
                  <button className={`btn btn-sm ${done ? "btn-ghost" : "btn-primary"}`} onClick={() => void openRoom(s)}>{done ? "Shoot more" : "Shoot"}</button>
                  {(status.mode ?? mode) !== "spin" ? (
                    <button className="btn btn-ghost btn-sm" onClick={() => setUploadingTo(s)} aria-label={`Upload files for ${s.name}`}>Upload</button>
                  ) : null}
                  {!s.ready && !pending ? (
                    <button className="btn btn-ghost btn-sm" aria-label={`Remove ${s.name}`} onClick={() => void removeRoom(s.id)}><Close size={16} /></button>
                  ) : null}
                </li>
              );
            })}
          </ul>
          <div className="quick">
            {extras.map((r) => <button key={r.name} type="button" onClick={() => void addRoom(r)}>+ {r.name}</button>)}
          </div>

          <div className="card card-pad stack">
            <div className="row" style={{ justifyContent: "space-between" }}>
              <b>Uploads</b>
              <span className="small muted">
                {!queue.loaded
                  ? "Checking for unsent shots…"
                  : queue.pending
                    ? `${queue.pending} file${queue.pending === 1 ? "" : "s"} · ${mb(queue.bytesLeft)} MB left`
                    : "All uploaded"}
              </span>
            </div>
            {queue.paused ? <p className="small" style={{ margin: 0, color: "var(--warn-ink)" }}>{queue.paused}</p> : null}
            {queue.pending ? <p className="small muted" style={{ margin: 0 }}>Your shots are saved on this phone. You can close this page; uploading continues next time you open it.</p> : null}
            {queue.failed.length ? (
              <div className="banner banner-warn small">
                <div>
                  {queue.failed.length} file{queue.failed.length === 1 ? "" : "s"} couldn&apos;t upload: {queue.failed[0].error}
                  <div className="row" style={{ marginTop: 6 }}>
                    <button className="btn btn-sm btn-secondary" onClick={() => uploader.current?.retryFailed()}>Try again</button>
                    <button className="btn btn-sm btn-ghost" onClick={() => queue.failed.forEach((f) => void uploader.current?.discard(f.clientId))}>Remove them</button>
                  </div>
                </div>
              </div>
            ) : null}
            <label className="check"><input type="checkbox" checked={wifiOnly} onChange={(e) => setWifiOnly(e.target.checked)} /> <span>Upload on Wi-Fi only (saves mobile data)</span></label>
          </div>

          <div className="card card-pad stack">
            {status.canFinish ? (
              <p style={{ margin: 0 }}>Every room is shot and uploaded. Send your tour and we&apos;ll put it together.</p>
            ) : (
              <p className="muted small" style={{ margin: 0 }}>{allShot && queue.pending ? "Almost there. Waiting for uploads to finish." : status.blockers.join(" ")}</p>
            )}
            <button className="btn btn-primary btn-lg btn-block" disabled={busy || !status.canFinish} onClick={() => void finish()}>
              {busy ? "Sending…" : "Finish and send tour"}
            </button>
            {onlyStaleUploads && allShot ? (
              <button className="btn btn-ghost btn-block" onClick={() => void finish(true)} disabled={busy}>
                Finish anyway (skip files that never finished uploading)
              </button>
            ) : null}
          </div>
        </>
      )}

      {uploadingTo ? (
        <RoomUpload
          key={`up-${uploadingTo.id}`}
          room={uploadingTo}
          mode={status.mode ?? mode}
          passesDone={[...new Set([...(status.scenes.find((sc) => sc.id === uploadingTo.id)?.passes ?? []), ...(localPasses[uploadingTo.id] ?? [])])]}
          onShot={(shot) => onShot(uploadingTo, shot)}
          onClose={() => { setUploadingTo(null); void refresh(); }}
        />
      ) : null}

      {shooting && (status.mode ?? mode) === "walk3d" ? (
        <Walk3DRoom
          key={shooting.id}
          room={shooting}
          passesDone={[...new Set([...(status.scenes.find((s) => s.id === shooting.id)?.passes ?? []), ...(localPasses[shooting.id] ?? [])])]}
          simulate={simulate}
          voice={voice}
          onShot={(shot) => onShot(shooting, shot)}
          onClose={closeRoom}
        />
      ) : shooting ? (
        <CameraRoom
          key={shooting.id}
          room={shooting}
          mode={status.mode ?? mode}
          alreadyTaken={0}
          simulate={simulate}
          voice={voice}
          onShot={(shot) => onShot(shooting, shot)}
          onClose={closeRoom}
        />
      ) : null}
    </div>
  );
}
