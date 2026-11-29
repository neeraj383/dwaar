"use client";
import { useEffect, useRef, useState } from "react";
import { Check } from "@/components/Icons";
import type { CaptureMode, RoomType } from "@/lib/capture/rooms";
import { ISSUE_TIPS } from "@/lib/capture/quality";
import { galleryReport, judgePass, PASS_ORDER, PASSES, type PassKey } from "@/lib/capture/walk3d";
import { CameraError, inspectVideoFile, prepareImageFile } from "@/lib/client/camera";
import type { CapturedShot } from "@/app/owner/listings/[id]/capture/CameraRoom";

type Props = {
  room: { id: number; name: string; type: RoomType };
  mode: CaptureMode;
  passesDone: string[];
  onShot: (shot: CapturedShot) => void;
  onClose: () => void;
};

type Row = { key: string; name: string; state: "checking" | "added" | "weak" | "refused"; note: string; shot?: CapturedShot };

const MAX_PHOTOS = 20; // a room's tour shows its newest 20 photos

// Upload pictures or videos for one room from a computer or the phone's gallery (Part 18): pick or drop files.
// Each file is prepared and checked on the device first; good ones go straight into the upload queue,
// weak ones (dark, blurry, short) wait for "Upload anyway". Never counts for the Verified badge.
export function RoomUpload({ room, mode, passesDone, onShot, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [over, setOver] = useState<string | null>(null);
  const [passes, setPasses] = useState<string[]>(passesDone);
  const seq = useRef(1000);

  useEffect(() => {
    const d = dialog.current;
    if (d && !d.open) d.showModal();
  }, []);

  const update = (key: string, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  const add = (shot: CapturedShot) => {
    onShot(shot);
    if (shot.pass) setPasses((p) => [...new Set([...p, shot.pass!])]);
  };

  async function takePhotos(files: File[]) {
    const room = MAX_PHOTOS - rows.filter((r) => r.state === "added").length;
    for (const file of files.slice(0, Math.max(0, room))) {
      const key = `${file.name}-${file.size}-${Math.random()}`;
      setRows((rs) => [...rs, { key, name: file.name, state: "checking", note: "Checking…" }]);
      try {
        const img = await prepareImageFile(file);
        const shot: CapturedShot = {
          blob: img.blob, kind: "photo", mime: "image/jpeg", seq: seq.current++, heading: null, pitch: null,
          quality: img.quality.score, width: img.width, height: img.height, issues: img.quality.issues,
          source: "gallery", capturedAt: new Date(file.lastModified || Date.now()).toISOString(),
        };
        const issue = img.quality.issues[0];
        if (issue) update(key, { state: "weak", note: `${ISSUE_TIPS[issue]}.`, shot });
        else { add(shot); update(key, { state: "added", note: `${img.width}×${img.height}, added` }); }
      } catch (err) {
        update(key, { state: "refused", note: err instanceof CameraError ? err.message : "This picture couldn't be used." });
      }
    }
    if (files.length > room) {
      setRows((rs) => [...rs, { key: `limit-${Date.now()}`, name: `${files.length - room} more`, state: "refused", note: `A room shows up to ${MAX_PHOTOS} photos; pick the best ones.` }]);
    }
  }

  async function takeVideo(file: File, pass: PassKey | null) {
    const key = `${pass ?? "video"}-${file.name}-${Math.random()}`;
    setRows((rs) => [...rs.filter((r) => !r.key.startsWith(`${pass ?? "video"}-`)), { key, name: file.name, state: "checking", note: "Checking the video…" }]);
    try {
      const info = await inspectVideoFile(file);
      const verdict = judgePass(galleryReport(pass ?? "chest", info), room.type);
      const shot: CapturedShot = {
        blob: file, kind: "video", mime: info.mime, seq: pass ? PASS_ORDER.indexOf(pass) : seq.current++, heading: null, pitch: null,
        quality: verdict.score, width: info.width, height: info.height, source: "gallery",
        capturedAt: new Date(file.lastModified || Date.now()).toISOString(),
        ...(pass ? { pass, report: galleryReport(pass, info) } : {}),
      };
      const fix = verdict.checks.find((c) => !c.ok)?.fix;
      const label = `${Math.round(info.seconds)} s, ${Math.min(info.width, info.height)}p`;
      if (!fix) { add(shot); update(key, { state: "added", note: `${label}, added` }); }
      else if (verdict.canKeep) update(key, { state: "weak", note: `${label}. ${fix}`, shot });
      else update(key, { state: "refused", note: `${label}. ${fix}` });
    } catch (err) {
      update(key, { state: "refused", note: err instanceof CameraError ? err.message : "This video couldn't be used." });
    }
  }

  const onFiles = (files: FileList | File[] | null, pass: PassKey | null = null) => {
    const list = Array.from(files ?? []);
    if (!list.length) return;
    if (mode === "photos") void takePhotos(list.filter((f) => /^image\//.test(f.type) || /\.(jpe?g|png|webp|heic|heif)$/i.test(f.name)));
    else void takeVideo(list[0], pass);
  };

  const zone = (id: string, label: string, hint: string, accept: string, multiple: boolean, pass: PassKey | null, done = false) => (
    <div key={id} className={`drop-zone ${over === id ? "over" : ""} ${done ? "done" : ""}`}
      onDragOver={(e) => { e.preventDefault(); setOver(id); }} onDragLeave={() => setOver(null)}
      onDrop={(e) => { e.preventDefault(); setOver(null); onFiles(e.dataTransfer.files, pass); }}>
      <input id={id} type="file" className="sr-only" accept={accept} multiple={multiple} onChange={(e) => { onFiles(e.currentTarget.files, pass); e.currentTarget.value = ""; }} />
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 16V4m0 0-4 4m4-4 4 4" /><path d="M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" /></svg>
      <b>{done ? <><Check size={16} /> {label}</> : label}</b>
      <span className="small muted">{hint}</span>
      <label htmlFor={id} className="btn btn-secondary btn-sm">{done ? "Replace" : multiple ? "Choose files" : "Choose a file"}</label>
    </div>
  );

  return (
    <dialog ref={dialog} className="filter-sheet upload-sheet" aria-label={`Upload for ${room.name}`} onClose={onClose}>
      <div className="stack">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <h2 style={{ fontSize: "1.2rem", margin: 0 }}>Upload for {room.name}</h2>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => dialog.current?.close()}>Done</button>
        </div>
        {mode === "spin" ? (
          <p style={{ margin: 0 }}>360° spins are shot in the app with the phone&apos;s motion sensors, so they can&apos;t be uploaded. To use pictures from your computer, start a new tour with <b>Quick photos</b>.</p>
        ) : mode === "photos" ? (
          zone(`up-${room.id}`, "Drop photos here", `JPEG, PNG or WebP, up to ${MAX_PHOTOS}. Take them from the corners so every wall is seen.`, "image/*", true, null)
        ) : mode === "walk3d" ? (
          <div className="drop-grid">
            {PASS_ORDER.map((p) => zone(`up-${room.id}-${p}`, `${PASSES[p].title} video`, p === "waist" ? "A slow walk along the walls, phone at your waist." : "The same walk, phone at your chest.", "video/mp4,video/quicktime,video/webm,video/*", false, p, passes.includes(p)))}
          </div>
        ) : (
          zone(`up-${room.id}`, "Drop a video here", "MP4, MOV or WebM, 15–60 s, at least 720p. Up to 500 MB.", "video/mp4,video/quicktime,video/webm,video/*", false, null)
        )}
        {rows.length ? (
          <ul className="upload-rows" aria-live="polite">
            {rows.map((r) => (
              <li key={r.key} className={r.state}>
                <span className="upload-dot" aria-hidden="true">{r.state === "added" ? <Check size={14} /> : r.state === "checking" ? "…" : "!"}</span>
                <span className="upload-name"><b>{r.name}</b><span className="small">{r.note}</span></span>
                {r.state === "weak" && r.shot ? (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => { add(r.shot!); update(r.key, { state: "added", note: "Added anyway" }); }}>Upload anyway</button>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
        {mode !== "spin" ? <p className="tiny muted" style={{ margin: 0 }}>Uploaded files build your tour (and 3D), but only tours filmed in the app get the Verified badge. Location and camera details are removed from photos.</p> : null}
      </div>
    </dialog>
  );
}
