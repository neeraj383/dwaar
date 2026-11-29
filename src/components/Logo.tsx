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

// The wordmark (2026-11-30, the user: "capitalise the M … make the two oo like eyes that look at the logo"):
// "Moovin" with its "oo" drawn as two eyes, pupils turned left towards the house mark beside it. The eyes are an
// inline SVG sized in em, so they follow the wordmark's font size, and use currentColor (mint on the teal header,
// teal on white, via .logo-oo). Screen readers get the plain name. Other names show plain.
export function Wordmark() {
  const name = appName();
  const i = name.toLowerCase().indexOf("oo");
  if (i < 0) return <>{name}</>;
  const cap = name.charAt(0).toUpperCase() + name.slice(1, i);
  return (
    <>
      <span className="sr-only">{cap + name.slice(i)}</span>
      <span aria-hidden="true">
        {cap}
        <svg className="logo-oo" viewBox="0 0 56 28" width="1.16em" height="0.58em" fill="none">
          <circle cx="14" cy="14" r="10.6" stroke="currentColor" strokeWidth="6" />
          <circle cx="42" cy="14" r="10.6" stroke="currentColor" strokeWidth="6" />
          <circle cx="10.2" cy="14.8" r="5" fill="currentColor" />
          <circle cx="38.2" cy="14.8" r="5" fill="currentColor" />
        </svg>
        {name.slice(i + 2)}
      </span>
    </>
  );
}
