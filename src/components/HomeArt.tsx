// A drawn placeholder for a home until real tour photos exist (no stock photos).
// Colours and window count come from the listing, so each card looks a little different.

const SKIES = [
  ["#fde7c8", "#f8d3a6"],
  ["#e5e9fb", "#cfd6f5"],
  ["#e3f1e8", "#c9e4d3"],
  ["#fbe3dc", "#f4c9bb"],
  ["#efe7fb", "#ddd0f5"],
];
const WALLS = ["#ffffff", "#fff8ec", "#f6f1ff", "#f2f7f4"];

export function HomeArt({ seed, bhk, type }: { seed: number; bhk: number; type: string }) {
  const [skyA, skyB] = SKIES[seed % SKIES.length];
  const wall = WALLS[(seed >> 1) % WALLS.length];
  const tall = type === "apartment";
  const floors = tall ? 4 : 2;
  const cols = Math.max(2, Math.min(4, bhk + 1));
  const bw = 70 + cols * 34;
  const bh = floors * 36 + 30;
  const bx = 160 - bw / 2;
  const by = 190 - bh;
  const windows = [];
  for (let f = 0; f < floors; f++) {
    for (let c = 0; c < cols; c++) {
      const lit = (seed + f * 3 + c) % 4 === 0;
      windows.push(
        <rect key={`${f}-${c}`} x={bx + 18 + c * ((bw - 36) / cols) + 4} y={by + 16 + f * 36}
          width={(bw - 36) / cols - 8} height="20" rx="3" fill={lit ? "#f29f05" : "#2b2f7a"} opacity={lit ? 0.85 : 0.18} />,
      );
    }
  }
  return (
    <svg viewBox="0 0 320 200" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Illustration of the home">
      <defs>
        <linearGradient id={`sky${seed}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={skyA} />
          <stop offset="1" stopColor={skyB} />
        </linearGradient>
      </defs>
      <rect width="320" height="200" fill={`url(#sky${seed})`} />
      <circle cx={60 + (seed % 5) * 45} cy="44" r="16" fill="#fff" opacity="0.7" />
      <ellipse cx="40" cy="196" rx="46" ry="26" fill="#9cc5a7" opacity="0.7" />
      <ellipse cx="292" cy="198" rx="50" ry="24" fill="#9cc5a7" opacity="0.7" />
      {!tall && <path d={`M${bx - 10} ${by + 4} L160 ${by - 34} L${bx + bw + 10} ${by + 4}Z`} fill="#c8553d" opacity="0.85" />}
      <rect x={bx} y={by} width={bw} height={bh} rx="6" fill={wall} stroke="#1c2230" strokeOpacity="0.08" />
      {windows}
      <path d={`M150 190 v-16 a10 10 0 0 1 20 0 v16Z`} fill="#2b2f7a" opacity="0.85" />
      <rect y="188" width="320" height="12" fill="#e6dfd3" />
    </svg>
  );
}
