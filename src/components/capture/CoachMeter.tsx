import type { CoachState } from "@/lib/capture/coach";

const PACE_LABEL = { still: "Keep moving, slowly", good: "Good pace", fast: "Too fast", unknown: "Hold the phone to start" } as const;
const UPRIGHT_LABEL = { upright: "Upright", tilted: "Point straight ahead", sideways: "Turned sideways", unknown: "" } as const;

// A small speedometer for filming: the needle sits in the green middle when the pace is right.
// Words and colour both carry the message, so it also works for colour-blind owners.
export function CoachMeter({ state, dark = false }: { state: CoachState; dark?: boolean }) {
  const angle = -90 + (state.meter / 100) * 180; // -90° (left, still) … +90° (right, too fast)
  const tone = state.pace === "fast" || state.upright === "sideways" || state.upright === "tilted" ? "bad" : state.pace === "good" ? "good" : "idle";
  return (
    <div className={`coach ${dark ? "coach-dark" : ""} coach-${tone}`} role="status" aria-live="polite">
      <svg viewBox="0 0 120 68" width="120" height="68" aria-hidden="true">
        <path d="M10 60 A50 50 0 0 1 36 18" className="arc arc-slow" />
        <path d="M38 17 A50 50 0 0 1 82 17" className="arc arc-good" />
        <path d="M84 18 A50 50 0 0 1 110 60" className="arc arc-fast" />
        <line x1="60" y1="60" x2="60" y2="18" className="needle" style={{ transform: `rotate(${angle}deg)` }} />
        <circle cx="60" cy="60" r="5" className="hub" />
      </svg>
      <div className="coach-text">
        <b>{PACE_LABEL[state.pace]}</b>
        {state.upright !== "unknown" ? <span className={state.upright === "upright" ? "ok" : "warn"}>{state.upright === "upright" ? "✓ " : "⚠ "}{UPRIGHT_LABEL[state.upright]}</span> : null}
        {state.tip ? <span className="coach-tip">{state.tip}</span> : null}
      </div>
    </div>
  );
}
