// The mark (Part 22, 2026-11-24; gold + black since 22b): a house whose front door stands open, with warm light spilling out. Dwaar means
// "door": home, welcome, and "see inside" (the tours). Black tile, gold lines, warm light. Drawn for this project;
// src/app/icon.svg is the same drawing (re-run node scripts/make-icons.mjs after changing either).
export function LogoMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect x="1" y="1" width="30" height="30" rx="9" fill="#1f2260" />
      <path d="M6.5 15.5 16 7.5l9.5 8" fill="none" stroke="#f29f05" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M9.5 13.5V24.5h13V13.5" fill="none" stroke="#f29f05" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="14.2" y="16.6" width="5" height="7.9" rx="0.6" fill="#ffe1a6" />
      <path d="M14.2 16.6 11.6 17.9v7.2l2.6-.6z" fill="#f29f05" />
      <path d="M14.2 24.5h5l2.4 2.4h-9.8z" fill="#ffe1a6" opacity="0.55" />
    </svg>
  );
}

export function appName(): string {
  return process.env.APP_NAME || "Dwaar";
}
