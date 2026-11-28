import { COVER_SLICES, type Alignment, type PassKey } from "@/lib/capture/walk3d";

// A spirit level: the bubble shows where the phone leans; it turns green inside the target circle.
export function LevelBubble({ a }: { a: Alignment }) {
  const ok = a.state === "ok";
  return (
    <div className={`w3-level ${ok ? "ok" : ""}`} aria-hidden="true">
      <svg viewBox="0 0 120 120" width="120" height="120">
        <circle cx="60" cy="60" r="54" className="w3-level-ring" />
        <line x1="60" y1="10" x2="60" y2="110" className="w3-level-cross" />
        <line x1="10" y1="60" x2="110" y2="60" className="w3-level-cross" />
        <circle cx="60" cy="60" r="16" className="w3-level-target" />
        <circle cx={60 + a.x * 40} cy={60 + a.y * 40} r="11" className="w3-level-bubble" />
      </svg>
    </div>
  );
}

// How much of the room the camera has pointed at, as a ring of 24 slices around the heading arrow.
export function CoverageRing({ filled, heading, pct }: { filled: Set<number>; heading: number | null; pct: number }) {
  const r = 46;
  const slices = Array.from({ length: COVER_SLICES }, (_, i) => {
    const a0 = (i / COVER_SLICES) * 2 * Math.PI - Math.PI / 2;
    const a1 = ((i + 1) / COVER_SLICES) * 2 * Math.PI - Math.PI / 2 - 0.05;
    const p = (a: number) => `${60 + r * Math.cos(a)} ${60 + r * Math.sin(a)}`;
    return <path key={i} d={`M ${p(a0)} A ${r} ${r} 0 0 1 ${p(a1)}`} className={filled.has(i) ? "w3-slice on" : "w3-slice"} />;
  });
  return (
    <div className="w3-cover" role="img" aria-label={`${pct}% of the room filmed`}>
      <svg viewBox="0 0 120 120" width="96" height="96">
        {slices}
        {heading !== null ? (
          <g style={{ transform: `rotate(${heading}deg)`, transformOrigin: "60px 60px" }}>
            <path d="M60 24 L67 40 L53 40 Z" className="w3-arrow" />
          </g>
        ) : null}
        <text x="60" y="66" textAnchor="middle" className="w3-pct">{pct}%</text>
      </svg>
      <span>of the room</span>
    </div>
  );
}

// A simple figure holding the phone at the waist or the chest.
export function PassFigure({ pass }: { pass: PassKey }) {
  const y = pass === "waist" ? 104 : 72;
  return (
    <svg viewBox="0 0 120 170" className="w3-figure" aria-hidden="true">
      <circle cx="50" cy="22" r="14" className="w3-body" />
      <path d="M50 38 C30 40 28 60 30 100 L32 160 M50 38 C70 40 72 60 70 100 L68 160 M50 40 L50 100" className="w3-body-line" />
      <path d={`M70 ${pass === "waist" ? 70 : 56} Q84 ${y - 6} 88 ${y}`} className="w3-body-line" />
      <rect x="86" y={y - 16} width="14" height="26" rx="3" className="w3-phone" />
      <path d={`M102 ${y - 3} L118 ${y - 12} L118 ${y + 6} Z`} className="w3-beam" />
      <line x1="4" y1={y - 3} x2="30" y2={y - 3} className="w3-height-line" />
      <text x="4" y={y - 8} className="w3-height-text">{pass === "waist" ? "waist" : "chest"}</text>
    </svg>
  );
}
