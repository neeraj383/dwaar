"use client";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { coachText } from "./coachText";
import "./coach.css";

// Four short tips that point at the real thing on the page (Part 25; fixed 2026-11-30). Each tip points at something
// small and on screen: the Where field, the first card's Verified badge and heart, the phone bar (or Log in on a
// computer). A tip whose target isn't on screen at this width is skipped. The spotlight follows the page and any
// sideways row as they scroll. Esc or "Skip tour" ends it; it never shows again on this device. The words follow
// the page's language (coachText).
const SELECTORS: string[][] = [
  [".hero3-field", ".hdr-search"],
  [".cp-badge-verified"],
  [".cp .save-btn", ".save-btn"],
  [".bottom-nav", ".nav .btn"],
];
const KEY = "dwaar:tour-seen";

// Laid out, and not hidden off the side of a sideways-scrolling row (the first card, not the fourth).
function usable(el: Element): boolean {
  const r = el.getBoundingClientRect();
  if (!(r.width > 0 && r.height > 0) || getComputedStyle(el).visibility === "hidden") return false;
  const row = el.closest(".listing-row, .cp-track");
  if (!row) return true;
  const box = row.getBoundingClientRect();
  return r.left >= box.left - 1 && r.right <= box.right + 1;
}

function findTarget(selectors: string[]): Element | null {
  for (const s of selectors) {
    const el = [...document.querySelectorAll(s)].find(usable);
    if (el) return el;
  }
  return null;
}

export default function CoachMarks({ onDone }: { onDone: () => void }) {
  const text = useRef(coachText(document.documentElement.lang)).current;
  const tips = useRef(SELECTORS.map((s, n) => ({ selectors: s, ...text.tips[n] })).filter((t) => findTarget(t.selectors))).current;
  const [i, setI] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const back = useRef<Element | null>(null);

  const finish = useCallback(() => {
    try { localStorage.setItem(KEY, new Date().toISOString()); } catch { /* fine */ }
    (back.current as HTMLElement | null)?.focus?.();
    onDone();
  }, [onDone]);

  // Bring the target into view (leaving room for the header and the tip box), then keep the spotlight on it while
  // the page, or the row it sits in, scrolls or resizes.
  useLayoutEffect(() => {
    const tip = tips[i];
    if (!tip) return;
    const el = findTarget(tip.selectors);
    if (!el) return;
    const r0 = el.getBoundingClientRect();
    const fixed = getComputedStyle(el).position === "fixed" || !!el.closest(".bottom-nav, .site-header");
    if (!fixed && (r0.top < 90 || r0.bottom > innerHeight - 220)) {
      const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
      el.scrollIntoView({ block: "center", inline: "nearest", behavior: reduce ? "auto" : "smooth" });
    }
    const update = () => { setRect(el.getBoundingClientRect()); };
    update();
    document.addEventListener("scroll", update, { passive: true, capture: true });
    addEventListener("resize", update);
    return () => {
      document.removeEventListener("scroll", update, { capture: true });
      removeEventListener("resize", update);
    };
  }, [i, tips]);

  useEffect(() => {
    back.current = document.activeElement;
    if (!tips.length) finish();
  }, [tips, finish]);

  useEffect(() => {
    boxRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") finish();
    };
    addEventListener("keydown", onKey);
    return () => { removeEventListener("keydown", onKey); };
  }, [i, finish]);

  const tip = tips[i];
  if (!tip || !rect) return null;
  const pad = 8;
  const boxW = Math.min(320, innerWidth - 24);
  // The tip box goes on whichever side of the target has more room, and always stays on screen.
  const below = rect.top + rect.height / 2 < innerHeight / 2;
  const left = Math.min(Math.max(12, rect.left + rect.width / 2 - boxW / 2), innerWidth - boxW - 12);
  const style = below
    ? { top: Math.min(Math.max(rect.bottom + pad + 12, 12), innerHeight - 220), left }
    : { bottom: Math.min(Math.max(innerHeight - rect.top + pad + 12, 12), innerHeight - 220), left };
  const last = i === tips.length - 1;

  return (
    <div className="ftour" role="presentation">
      <div className="ftour-spot" aria-hidden="true"
        style={{ top: rect.top - pad, left: rect.left - pad, width: rect.width + pad * 2, height: rect.height + pad * 2 }} />
      <div ref={boxRef} className={`ftour-box ${below ? "is-below" : "is-above"}`} style={style}
        role="dialog" aria-modal="false" aria-labelledby="ftour-t" aria-describedby="ftour-b" tabIndex={-1} key={i}>
        <p className="ftour-count tiny">{text.count.replace("{i}", String(i + 1)).replace("{n}", String(tips.length))}</p>
        <h2 id="ftour-t">{tip.title}</h2>
        <p id="ftour-b">{tip.body}</p>
        <div className="ftour-actions">
          <button type="button" className="link-quiet" onClick={finish}>{text.skip}</button>
          <span className="row" style={{ gap: 8 }}>
            {i > 0 ? <button type="button" className="btn btn-ghost btn-sm" onClick={() => setI(i - 1)}>{text.back}</button> : null}
            <button type="button" className="btn btn-primary btn-sm" onClick={() => (last ? finish() : setI(i + 1))}>{last ? text.done : text.next}</button>
          </span>
        </div>
      </div>
    </div>
  );
}
