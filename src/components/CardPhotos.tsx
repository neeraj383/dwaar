"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "./Icons";

export type CardPhoto = { src: string; alt: string };

type Props = { href: string; title: string; photos: CardPhoto[]; badge?: React.ReactNode; eager?: boolean; children?: React.ReactNode; morph?: string };

// A card's photos, Airbnb style (Part 21): swipe on phones (CSS scroll-snap, no script needed), arrows on hover on
// computers, dots for where you are. Only the first photo loads with the page; the rest load as you swipe.
export function CardPhotos({ href, title, photos, badge, eager, children, morph }: Props) {
  const track = useRef<HTMLAnchorElement>(null);
  const [at, setAt] = useState(0);
  // Photos that finished loading before the page became interactive never fire onLoad: mark them now.
  useEffect(() => {
    track.current?.querySelectorAll("img").forEach((img) => { if (img.complete && img.naturalWidth) img.classList.add("is-loaded"); });
  }, []);
  const go = (dir: 1 | -1) => {
    const t = track.current;
    if (!t) return;
    t.scrollTo({ left: Math.max(0, Math.min(photos.length - 1, at + dir)) * t.clientWidth, behavior: "smooth" });
  };
  const onScroll = () => {
    const t = track.current;
    if (t && t.clientWidth) setAt(Math.round(t.scrollLeft / t.clientWidth));
  };
  return (
    // morph (Part 27): the first photo's view-transition name, shared with the home page's main photo.
    <div className="cp" style={morph ? ({ "--morph": morph } as React.CSSProperties) : undefined}>
      {/* The photos repeat the card's main link (below), so they're skipped by keyboard and screen readers. */}
      <Link href={href} className="cp-track" ref={track} onScroll={onScroll} tabIndex={-1} aria-hidden="true">
        {photos.map((p, i) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={p.src} src={p.src} alt={i === 0 ? title : ""} loading={i === 0 && eager ? "eager" : "lazy"} decoding="async"
            onLoad={(e) => e.currentTarget.classList.add("is-loaded")} />
        ))}
      </Link>
      {badge}
      {photos.length > 1 ? (
        <>
          <button type="button" className="cp-arrow cp-prev" onClick={() => go(-1)} disabled={at === 0} aria-label={`Previous photo of ${title}`} tabIndex={-1}>
            <ChevronLeft size={16} />
          </button>
          <button type="button" className="cp-arrow cp-next" onClick={() => go(1)} disabled={at >= photos.length - 1} aria-label={`Next photo of ${title}`} tabIndex={-1}>
            <ChevronRight size={16} />
          </button>
          <span className="cp-dots" aria-hidden="true">
            {photos.slice(0, 5).map((p, i) => <i key={p.src} className={i === Math.min(at, 4) ? "on" : ""} />)}
          </span>
        </>
      ) : null}
      {children}
    </div>
  );
}
