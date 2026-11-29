// The mark (Part 34, 2026-11-29, chosen by the user): two house roofs that join into the M of Moovin, with a small
// marigold door between them, your way in. Moovin teal tile, white roofs. Simple enough to read at 16 px.
// src/app/icon.svg is the same drawing (re-run node scripts/make-icons.mjs after changing either).
// onDark: on the teal header and footer the tile turns white with teal roofs, so it still stands out.
export function LogoMark({ size = 32, onDark = false }: { size?: number; onDark?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="8" fill={onDark ? "#fff" : "#0b7a6f"} />
      <path d="M6.5 23V13.5l5-5 4.5 4.5 4.5-4.5 5 5V23" fill="none" stroke={onDark ? "#0b7a6f" : "#fff"} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="14" y="16.5" width="4" height="6.5" rx="1.25" fill="#ffb547" />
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
