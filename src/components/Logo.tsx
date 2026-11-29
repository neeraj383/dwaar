// The mark (2026-11-30, chosen by the user): a solid white house whose two-peak roof is the M of Moovin, with a
// marigold play-button door: homes you can watch before you visit. Moovin teal tile. Reads at 16 px.
// src/app/icon.svg is the same drawing (re-run node scripts/make-icons.mjs after changing either).
// onDark: on the teal header and footer the tile turns white with a teal house, so it still stands out.
export function LogoMark({ size = 32, onDark = false }: { size?: number; onDark?: boolean }) {
  const tile = onDark ? "#fff" : "#0a7066";
  const house = onDark ? "#0a7066" : "#fff";
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="8" fill={tile} />
      <path d="M7 25V14.2l4.6-5.2 4.4 4.6 4.4-4.6L25 14.2V25z" fill={house} stroke={house} strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M14 16.6v6.6l5.3-3.3z" fill="#ffb547" stroke="#ffb547" strokeWidth="1.3" strokeLinejoin="round" />
    </svg>
  );
}

export function appName(): string {
  return process.env.APP_NAME || "Moovin";
}

// The wordmark: the name in lowercase, with its "oo" picked out (two eyes looking round a home). Other names show plain.
export function Wordmark() {
  const name = appName().toLowerCase();
  const i = name.indexOf("oo");
  if (i < 0) return <>{name}</>;
  return <>{name.slice(0, i)}<span className="logo-oo">oo</span>{name.slice(i + 2)}</>;
}
