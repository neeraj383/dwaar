"use client";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import "./coach.css";

// Four short tips that point at the real thing on the page (Part 25). A tip whose target isn't on screen at this
// width (the phone bar on a computer) is skipped. Esc or "Skip tour" ends it; it never shows again on this device.
type Tip = { selectors: string[]; title: string; body: string };
const TIPS: Tip[] = [
  { selectors: [".hero3-search", ".hdr-search"], title: "Search your way", body: "Pick an area, budget and size. Typing \"2bhk in HSR under 30k\" works too." },
  { selectors: [".cp-badge-verified"], title: "Verified means filmed on the spot", body: "The owner shot the tour inside the home, with our app, at the map pin. No brokers' stock photos." },
  { selectors: [".save-btn"], title: "Shortlist with the heart", body: "Save homes you like, add notes, and compare up to 3 side by side." },
  { selectors: [".bottom-nav", ".nav .btn"], title: "Visits and chat, number hidden", body: "Log in to book a visit or message an owner. Your phone number is never shown." },
];
const KEY = "dwaar:tour-seen";

function visible(el: Element): boolean {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden";
}

function findTarget(tip: Tip): Element | null {
  for (const s of tip.selectors) {
    const el = [...document.querySelectorAll(s)].find(visible);
    if (el) return el;
  }
  return null;
}

export default function CoachMarks({ onDone }: { onDone: () => void }) {
  const tips = useRef(TIPS.filter((t) => findTarget(t))).current;
  const [i, setI] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const back = useRef<Element | null>(null);

  const finish = useCallback(() => {
    try { localStorage.setItem(KEY, new Date().toISOString()); } catch { /* fine */ }
    (back.current as HTMLElement | null)?.focus?.();
    onDone();
  }, [onDone]);

  // Keep the spotlight on the target while the page scrolls or resizes.
  useLayoutEffect(() => {
    const tip = tips[i];
    if (!tip) return;
    const el = findTarget(tip);
    if (!el) return;
    const r0 = el.getBoundingClientRect();
    if (r0.top < 70 || r0.bottom > innerHeight - 160) {
      const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
      el.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" });
    }
    const update = () => { setRect(el.getBoundingClientRect()); };
    update();
    addEventListener("scroll", update, { passive: true });
    addEventListener("resize", update);
    return () => {
      removeEventListener("scroll", update);
      removeEventListener("resize", update);
    };
  }, [i, tips]);

  useEffect(() => {
    back.current = document.activeElement;
    if (!tips.length) finish();
  }, [tips, finish]);

  useEffect(() => {
    boxRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") finish();
    };
    addEventListener("keydown", onKey);
    return () => { removeEventListener("keydown", onKey); };
  }, [i, finish]);

  const tip = tips[i];
  if (!tip || !rect) return null;
  const pad = 8;
  const below = rect.top + rect.height / 2 < innerHeight / 2;
  const left = Math.min(Math.max(12, rect.left + rect.width / 2 - 160), innerWidth - 332);
  const style = below ? { top: Math.min(rect.bottom + pad + 12, innerHeight - 200), left } : { bottom: Math.max(innerHeight - rect.top + pad + 12, 12), left };
  const last = i === tips.length - 1;

  return (
    <div className="ftour" role="presentation">
      <div className="ftour-spot" aria-hidden="true"
        style={{ top: rect.top - pad, left: rect.left - pad, width: rect.width + pad * 2, height: rect.height + pad * 2 }} />
      <div ref={boxRef} className={`ftour-box ${below ? "is-below" : "is-above"}`} style={style}
        role="dialog" aria-modal="false" aria-labelledby="ftour-t" aria-describedby="ftour-b" tabIndex={-1} key={i}>
        <p className="ftour-count tiny">{i + 1} of {tips.length}</p>
        <h2 id="ftour-t">{tip.title}</h2>
        <p id="ftour-b">{tip.body}</p>
        <div className="ftour-actions">
          <button type="button" className="link-quiet" onClick={finish}>Skip tour</button>
          <span className="row" style={{ gap: 8 }}>
            {i > 0 ? <button type="button" className="btn btn-ghost btn-sm" onClick={() => setI(i - 1)}>Back</button> : null}
            <button type="button" className="btn btn-primary btn-sm" onClick={() => (last ? finish() : setI(i + 1))}>{last ? "Got it" : "Next"}</button>
          </span>
        </div>
      </div>
    </div>
  );
}
