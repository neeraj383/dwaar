"use client";
import dynamic from "next/dynamic";
import { useRef, useState } from "react";
import type { ShowcaseRoom as Room } from "@/lib/tours";

// The 3D viewer (three.js and the splat viewer) downloads only when someone taps "Open in 3D".
const Splat3DViewer = dynamic(() => import("@/components/Splat3DViewer").then((m) => m.Splat3DViewer), { ssr: false });

// One sample room on the 3D showcase (Part 33): its picture, then the full-screen 3D walk on tap.
export function ShowcaseRoom({ room, badge = "Sample · 3D" }: { room: Room; badge?: string }) {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const mb = room.three.bytes ? (room.three.bytes / 1e6).toFixed(1) : null;
  return (
    <article className="card s3-card">
      <div className="s3-poster">
        {room.poster ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={room.poster} alt={`${room.room}, the room filmed for this 3D model`} loading="lazy" />
        ) : room.video ? (
          // A room filmed as video: its first second as the picture (only the start of the file is fetched).
          <video src={`${room.video}#t=1`} preload="metadata" muted playsInline aria-label={`${room.room}, from the video filmed for this 3D model`} />
        ) : <div className="s3-poster-blank" aria-hidden="true">3D</div>}
        <span className="s3-badge">{badge}</span>
      </div>
      <div className="card-pad stack" style={{ gap: 8 }}>
        <h3 style={{ margin: 0 }}>{room.title}</h3>
        <p className="small muted" style={{ margin: 0 }}>
          {room.place ? `${room.place} · ` : ""}{room.three.walk ? `${room.three.walk.stops.length} spots to stand on` : "Look around freely"}{room.three.partial ? " · partly joined" : ""}
        </p>
        <button ref={btn} type="button" className="btn btn-primary btn-block" onClick={() => setOpen(true)}>
          Open in 3D{mb ? ` (${mb} MB)` : ""}
        </button>
      </div>
      {open ? <Splat3DViewer roomName={room.title} three={room.three} onClose={() => { setOpen(false); setTimeout(() => btn.current?.focus(), 0); }} /> : null}
    </article>
  );
}
