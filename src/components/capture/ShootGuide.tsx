"use client";
import { useRef, useState } from "react";
import { scrollBehavior } from "@/lib/client/motion";

// The four rules for a good tour, as swipeable cards with simple moving drawings.
// Shown before an owner's first shoot, from "How to shoot" in the capture screen, and on /how-to-shoot.
// The lessons come from the 3D test: one room at a time, slow sideways walking, upright, no mirrors or people.

export const GUIDE_CARDS = [
  { key: "room", title: "One room at a time", text: "Finish a room, stop, then start the next one. Don't walk the whole home in one go." },
  { key: "walls", title: "Walk along the walls", text: "Move slowly around the edge of the room with the phone pointing into the middle, so every corner is seen from a few places." },
  { key: "upright", title: "Slow and upright", text: "Small, smooth steps and gentle turns. Hold the phone upright at chest height, and never turn it sideways halfway." },
  { key: "light", title: "Lights on, people out", text: "Switch on every light and open the curtains. Ask family to step out of the room, and avoid filming mirrors." },
] as const;

function Art({ k }: { k: (typeof GUIDE_CARDS)[number]["key"] }) {
  if (k === "room") return (
    <svg viewBox="0 0 240 150" className="guide-art" aria-hidden="true">
      <rect x="20" y="20" width="200" height="110" rx="6" className="ga-wall" />
      <line x1="110" y1="20" x2="110" y2="130" className="ga-wall" /><line x1="110" y1="80" x2="220" y2="80" className="ga-wall" />
      <rect x="22" y="22" width="86" height="106" rx="4" className="ga-active" />
      <text x="65" y="80" textAnchor="middle" className="ga-label">Now</text>
      <text x="165" y="55" textAnchor="middle" className="ga-label muted">Next</text>
      <text x="165" y="110" textAnchor="middle" className="ga-label muted">Later</text>
    </svg>
  );
  if (k === "walls") return (
    <svg viewBox="0 0 240 150" className="guide-art" aria-hidden="true">
      <rect x="30" y="18" width="180" height="114" rx="6" className="ga-wall" />
      <rect x="48" y="36" width="144" height="78" rx="4" className="ga-path" />
      <g className="ga-walker"><circle r="7" className="ga-phone" /><path d="M0 0 L22 -10 L22 10 Z" className="ga-cone" /></g>
      <rect x="95" y="62" width="50" height="26" rx="4" className="ga-sofa" />
    </svg>
  );
  if (k === "upright") return (
    <svg viewBox="0 0 240 150" className="guide-art" aria-hidden="true">
      <rect x="40" y="25" width="50" height="95" rx="9" className="ga-phone-body" />
      <rect x="47" y="34" width="36" height="72" rx="3" className="ga-screen" />
      <text x="65" y="140" textAnchor="middle" className="ga-label">Upright ✓</text>
      <g transform="translate(130 50)"><rect x="0" y="0" width="80" height="42" rx="8" className="ga-phone-body faded" /><line x1="-6" y1="-6" x2="86" y2="48" className="ga-cross" /><line x1="86" y1="-6" x2="-6" y2="48" className="ga-cross" /></g>
      <text x="170" y="140" textAnchor="middle" className="ga-label muted">Not sideways</text>
    </svg>
  );
  return (
    <svg viewBox="0 0 240 150" className="guide-art" aria-hidden="true">
      <g transform="translate(60 62)" className="ga-bulb"><circle r="20" /><rect x="-8" y="18" width="16" height="12" rx="2" /><g className="ga-rays"><line x1="0" y1="-30" x2="0" y2="-40" /><line x1="28" y1="-14" x2="37" y2="-20" /><line x1="-28" y1="-14" x2="-37" y2="-20" /></g></g>
      <g transform="translate(150 35)"><rect width="34" height="54" rx="4" className="ga-mirror" /><line x1="-6" y1="-6" x2="40" y2="60" className="ga-cross" /><line x1="40" y1="-6" x2="-6" y2="60" className="ga-cross" /></g>
      <g transform="translate(205 40)"><circle cx="0" cy="8" r="8" className="ga-person" /><path d="M-12 46 Q0 14 12 46" className="ga-person" /><line x1="-16" y1="-4" x2="16" y2="50" className="ga-cross" /></g>
      <text x="60" y="140" textAnchor="middle" className="ga-label">Lights on</text>
      <text x="180" y="140" textAnchor="middle" className="ga-label muted">No mirrors, no people</text>
    </svg>
  );
}

type Props = { practiseHref?: string; onDone?: () => void; doneLabel?: string };

export function ShootGuide({ practiseHref, onDone, doneLabel = "I'm ready" }: Props) {
  const [i, setI] = useState(0);
  const track = useRef<HTMLOListElement>(null);
  const settle = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Buttons scroll the card strip itself (not the page), and remember where they're heading.
  const go = (n: number) => {
    const k = Math.max(0, Math.min(GUIDE_CARDS.length - 1, n));
    setI(k);
    const el = track.current;
    el?.scrollTo({ left: k * el.clientWidth, behavior: scrollBehavior() });
  };
  // Swipes: read the card only once scrolling has settled, so a slide in progress can't jump the dots back.
  const onScroll = () => {
    if (settle.current) clearTimeout(settle.current);
    settle.current = setTimeout(() => {
      const el = track.current;
      if (el) setI(Math.round(el.scrollLeft / Math.max(1, el.clientWidth)));
    }, 140);
  };
  const last = i === GUIDE_CARDS.length - 1;
  return (
    <section className="guide" aria-roledescription="carousel" aria-label="How to shoot a good tour">
      <ol className="guide-track" ref={track} onScroll={onScroll}>
        {GUIDE_CARDS.map((c, n) => (
          <li key={c.key} className="guide-card" aria-roledescription="slide" aria-label={`${n + 1} of ${GUIDE_CARDS.length}: ${c.title}`}>
            <Art k={c.key} />
            <span className="guide-step">{n + 1} of {GUIDE_CARDS.length}</span>
            <h3>{c.title}</h3>
            <p>{c.text}</p>
          </li>
        ))}
      </ol>
      <div className="guide-nav">
        <div className="guide-dots" aria-hidden="true">{GUIDE_CARDS.map((c, n) => <span key={c.key} className={n === i ? "on" : ""} />)}</div>
        <div className="row" style={{ gap: 8 }}>
          {i > 0 ? <button type="button" className="btn btn-ghost btn-sm" onClick={() => go(i - 1)}>Back</button> : null}
          {!last ? <button type="button" className="btn btn-primary btn-sm" onClick={() => go(i + 1)}>Next tip</button> : null}
          {last && practiseHref ? <a href={practiseHref} className="btn btn-secondary btn-sm">Practise for 15 s</a> : null}
          {last && onDone ? <button type="button" className="btn btn-primary btn-sm" onClick={onDone}>{doneLabel}</button> : null}
        </div>
      </div>
    </section>
  );
}
