"use client";
import { useRef, useState } from "react";
import { Close, Grid } from "./Icons";

export type MosaicPhoto = { lg: string; sm: string; alt: string };

type Labels = { sample: string; showAll: string; count: string; close: string };
type Props = { title: string; photos: MosaicPhoto[]; sample?: boolean; morph?: string; labels?: Labels };

// A home's photos, Airbnb style (Part 21): one big photo and four small on computers, a swipeable strip with a
// counter on phones, and "Show all photos" opening every photo in a full-screen gallery (a native <dialog>: Esc
// closes it and focus returns to the button).
export function PhotoMosaic({ title, photos, sample, morph, labels }: Props) {
  const L = labels ?? { sample: "Sample photos, not this home", showAll: "Show all photos", count: `${photos.length} photos`, close: "Close" };
  const dialog = useRef<HTMLDialogElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);
  const open = (i = 0) => {
    const d = dialog.current;
    if (!d) return;
    d.showModal();
    // Bring the tapped photo into view inside the gallery.
    requestAnimationFrame(() => d.querySelectorAll("figure")[i]?.scrollIntoView({ block: "start" }));
  };
  const onScroll = () => {
    const s = strip.current;
    if (s && s.clientWidth) setAt(Math.round(s.scrollLeft / s.clientWidth));
  };
  if (!photos.length) return null;
  return (
    <div className="pm" style={morph ? ({ "--morph": morph } as React.CSSProperties) : undefined}>
      {/* Computers: the mosaic. */}
      <div className={`pm-grid pm-n${Math.min(photos.length, 5)}`}>
        {photos.slice(0, 5).map((p, i) => (
          <button key={p.lg} type="button" className={`pm-cell${i === 0 ? " pm-main" : ""}`} onClick={() => open(i)} aria-label={`Open photo ${i + 1} of ${photos.length}: ${p.alt}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={i === 0 ? p.lg : p.sm} alt="" loading={i === 0 ? "eager" : "lazy"} fetchPriority={i === 0 ? "high" : undefined} />
          </button>
        ))}
      </div>
      {/* Phones: swipe through, with a counter. */}
      <div className="pm-strip" ref={strip} onScroll={onScroll}>
        {photos.map((p, i) => (
          <button key={p.lg} type="button" className="pm-slide" onClick={() => open(i)} aria-label={`Open photo ${i + 1} of ${photos.length}: ${p.alt}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={p.sm} alt="" loading={i === 0 ? "eager" : "lazy"} />
          </button>
        ))}
      </div>
      <span className="pm-count" aria-hidden="true">{at + 1} / {photos.length}</span>
      {sample ? <span className="cp-sample pm-sample">{L.sample}</span> : null}
      <button type="button" className="pm-all" onClick={() => open(0)}><Grid size={16} /> {L.showAll}</button>

      <dialog ref={dialog} className="pm-dialog" aria-label={`Photos of ${title}`}>
        <div className="pm-dialog-bar">
          <b>{L.count}{sample ? ` · ${L.sample}` : ""}</b>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => dialog.current?.close()}><Close size={16} /> {L.close}</button>
        </div>
        <div className="pm-gallery">
          {photos.map((p) => (
            <figure key={p.lg}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.lg} alt={p.alt} loading="lazy" />
            </figure>
          ))}
        </div>
      </dialog>
    </div>
  );
}
