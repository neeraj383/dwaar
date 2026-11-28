import { SEGMENTS, SEGMENT_DEG, angleDiff } from "@/lib/capture/spin";

type Props = {
  filled: ReadonlySet<number>;
  heading: number | null; // where the phone points now
  start: number | null; // where the spin began
  size?: number;
};

// The ring that fills as the owner turns. Green slices are done; the gold notch is where the phone points.
export function SpinRing({ filled, heading, start, size = 240 }: Props) {
  const r = size / 2 - 14;
  const c = size / 2;
  const arc = (i: number) => {
    const a0 = ((i * SEGMENT_DEG - SEGMENT_DEG / 2 + 1.5 - 90) * Math.PI) / 180;
    const a1 = ((i * SEGMENT_DEG + SEGMENT_DEG / 2 - 1.5 - 90) * Math.PI) / 180;
    return `M ${c + r * Math.cos(a0)} ${c + r * Math.sin(a0)} A ${r} ${r} 0 0 1 ${c + r * Math.cos(a1)} ${c + r * Math.sin(a1)}`;
  };
  const rel = heading !== null && start !== null ? angleDiff(heading, start) : null;
  const pointer = rel !== null ? ((rel - 90) * Math.PI) / 180 : null;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`${filled.size} of ${SEGMENTS} directions captured`}>
      {Array.from({ length: SEGMENTS }, (_, i) => (
        <path key={i} d={arc(i)} fill="none" strokeLinecap="round" strokeWidth={12}
          stroke={filled.has(i) ? "#3ecf8e" : "rgba(255,255,255,0.28)"} />
      ))}
      {pointer !== null ? (
        <circle cx={c + r * Math.cos(pointer)} cy={c + r * Math.sin(pointer)} r={10} fill="#f29f05" stroke="#fff" strokeWidth={3} />
      ) : null}
      <text x={c} y={c - 4} textAnchor="middle" fill="#fff" fontSize={30} fontWeight={700}>{filled.size}/{SEGMENTS}</text>
      <text x={c} y={c + 22} textAnchor="middle" fill="rgba(255,255,255,0.8)" fontSize={13}>
        {start === null ? "Hold still to begin" : filled.size >= SEGMENTS ? "Room done!" : "Turn slowly to the right"}
      </text>
    </svg>
  );
}
