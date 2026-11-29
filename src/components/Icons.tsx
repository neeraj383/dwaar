// Moovin's line icons (2026-11-30: one set, no emoji). 24px grid, 1.8 stroke, round caps, currentColor, so every icon
// matches the text it sits beside. Add new ones here in the same style rather than using emoji or symbols.
type P = { size?: number; className?: string };
const base = (size = 18, className?: string) => ({ width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true, className });

export const ShieldCheck = ({ size, className }: P) => (<svg {...base(size, className)}><path d="M12 3l7 3v5c0 4.5-3 8.3-7 10-4-1.7-7-5.5-7-10V6l7-3z" /><path d="M9 12l2 2 4-4" /></svg>);
export const Warning = ({ size, className }: P) => (<svg {...base(size, className)}><path d="M12 4l9 16H3l9-16z" /><path d="M12 10v4M12 17.5v.01" /></svg>);
export const Pin = ({ size, className }: P) => (<svg {...base(size, className)}><path d="M12 21s-7-6.3-7-11.5A7 7 0 0 1 19 9.5C19 14.7 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.5" /></svg>);
export const Spin360 = ({ size, className }: P) => (<svg {...base(size, className)}><ellipse cx="12" cy="12" rx="9" ry="4" /><path d="M16 15.5l2.5 1L17 19" /><path d="M12 4v4" /></svg>);
export const Calendar = ({ size, className }: P) => (<svg {...base(size, className)}><rect x="3.5" y="5" width="17" height="15" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /></svg>);
export const Chat = ({ size, className }: P) => (<svg {...base(size, className)}><path d="M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H10l-5 4V6a1 1 0 0 1 1-1z" /></svg>);
export const Info = ({ size, className }: P) => (<svg {...base(size, className)}><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8v.01" /></svg>);
export const Lock = ({ size, className }: P) => (<svg {...base(size, className)}><rect x="5" y="10.5" width="14" height="10" rx="2" /><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" /></svg>);
export const Camera = ({ size, className }: P) => (<svg {...base(size, className)}><path d="M4 8h3l2-3h6l2 3h3v11H4V8z" /><circle cx="12" cy="13" r="3.5" /></svg>);
export const Bed = ({ size, className }: P) => (<svg {...base(size, className)}><path d="M3 18v-7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v7M3 15h18M3 18v2M21 18v2" /><path d="M7 9V7a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v2" /></svg>);
// An armchair-style sofa: back, arms and seat (the old drawing read as a car).
export const Sofa = ({ size, className }: P) => (<svg {...base(size, className)}><path d="M6 10V8a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v2" /><path d="M4 18v-6a2 2 0 0 1 4 0v2h8v-2a2 2 0 0 1 4 0v6z" /><path d="M6 18v2M18 18v2" /></svg>);
export const Area = ({ size, className }: P) => (<svg {...base(size, className)}><rect x="4" y="4" width="16" height="16" rx="2" /><path d="M4 9h3M4 14h2M9 4v3M14 4v2" /></svg>);
export const Sparkle = ({ size, className }: P) => (<svg {...base(size, className)}><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3z" /></svg>);
export const Paw = ({ size, className }: P) => (<svg {...base(size, className)}><circle cx="7" cy="10" r="1.8" /><circle cx="11" cy="6.5" r="1.8" /><circle cx="15.5" cy="7" r="1.8" /><circle cx="18" cy="11" r="1.8" /><path d="M8 17c0-2.8 2-5 4.5-5s4.5 2.2 4.5 5c0 1.6-1.4 2.5-3 2-1-.3-2-.3-3 0-1.6.5-3-.4-3-2z" /></svg>);
export const Rupee = ({ size, className }: P) => (<svg {...base(size, className)}><path d="M7 5h10M7 9h10M7 5c5 0 7 1.5 7 4s-2 4-7 4l7 7" /></svg>);
export const Family = ({ size, className }: P) => (<svg {...base(size, className)}><circle cx="8" cy="7" r="2.5" /><circle cx="16" cy="7" r="2.5" /><circle cx="12" cy="13" r="2" /><path d="M4 20v-3a4 4 0 0 1 4-4M20 20v-3a4 4 0 0 0-4-4M9.5 20v-1.5a2.5 2.5 0 0 1 5 0V20" /></svg>);
export const Key = ({ size, className }: P) => (<svg {...base(size, className)}><circle cx="8" cy="15" r="4" /><path d="M11 12l8-8M16 7l2 2M14 9l2 2" /></svg>);
export const Grid = ({ size, className }: P) => (<svg {...base(size, className)}><rect x="4" y="4" width="7" height="7" rx="1.5" /><rect x="13" y="4" width="7" height="7" rx="1.5" /><rect x="4" y="13" width="7" height="7" rx="1.5" /><rect x="13" y="13" width="7" height="7" rx="1.5" /></svg>);
export const ChevronLeft = ({ size, className }: P) => (<svg {...base(size, className)}><path d="M15 5l-7 7 7 7" /></svg>);
export const ChevronRight = ({ size, className }: P) => (<svg {...base(size, className)}><path d="M9 5l7 7-7 7" /></svg>);
export const ArrowRight = ({ size, className }: P) => (<svg {...base(size, className)}><path d="M5 12h14M13 6l6 6-6 6" /></svg>);
export const Search = ({ size, className }: P) => (<svg {...base(size, className)}><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4.2-4.2" /></svg>);
export const Home = ({ size, className }: P) => (<svg {...base(size, className)}><path d="M4 11l8-7 8 7" /><path d="M6 9.5V20h12V9.5" /><path d="M10 20v-5h4v5" /></svg>);

// 2026-11-30: icons that replace emoji and text symbols.
export const Bell = ({ size, className }: P) => (<svg {...base(size, className)}><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z" /><path d="M10 20.5a2 2 0 0 0 4 0" /></svg>);
export const Check = ({ size, className }: P) => (<svg {...base(size, className)}><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>);
export const Close = ({ size, className }: P) => (<svg {...base(size, className)}><path d="M6 6l12 12M18 6L6 18" /></svg>);
export const Star = ({ size, className }: P) => (<svg {...base(size, className)}><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z" /></svg>);
export const Heart = ({ size, className }: P) => (<svg {...base(size, className)}><path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z" /></svg>);
export const Compass = ({ size, className }: P) => (<svg {...base(size, className)}><circle cx="12" cy="12" r="9" /><path d="M15.5 8.5l-2 5-5 2 2-5z" /></svg>);
export const Phone = ({ size, className }: P) => (<svg {...base(size, className)}><rect x="7" y="3" width="10" height="18" rx="2.5" /><path d="M11 18h2" /></svg>);
export const Move = ({ size, className }: P) => (<svg {...base(size, className)}><rect x="8" y="5" width="8" height="14" rx="2" /><path d="M4.5 9.5L3 12l1.5 2.5M19.5 9.5L21 12l-1.5 2.5" /></svg>);
export const Cube = ({ size, className }: P) => (<svg {...base(size, className)}><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z" /><path d="M4 7.5l8 4.5 8-4.5M12 12v9" /></svg>);
export const Play = ({ size, className }: P) => (<svg {...base(size, className)}><rect x="3" y="5" width="18" height="14" rx="3" /><path d="M10 9v6l5-3z" /></svg>);
export const Car = ({ size, className }: P) => (<svg {...base(size, className)}><path d="M5 16v-4l2-5h10l2 5v4" /><path d="M3 16h18v2H3zM7 18v2M17 18v2" /><circle cx="7.5" cy="13" r=".6" /><circle cx="16.5" cy="13" r=".6" /></svg>);
export const Bike = ({ size, className }: P) => (<svg {...base(size, className)}><circle cx="6" cy="16" r="3.5" /><circle cx="18" cy="16" r="3.5" /><path d="M6 16l4-7h5l3 7M10 9l3 7M14 6h2" /></svg>);
export const Lift = ({ size, className }: P) => (<svg {...base(size, className)}><rect x="5" y="3" width="14" height="18" rx="2" /><path d="M12 3v18M8.5 10l-1-1.5-1 1.5M15.5 8.5l1 1.5 1-1.5" /></svg>);
export const Bolt = ({ size, className }: P) => (<svg {...base(size, className)}><path d="M13 3L5 13.5h6L10 21l8-10.5h-6z" /></svg>);
export const Drop = ({ size, className }: P) => (<svg {...base(size, className)}><path d="M12 3.5s6 6.4 6 10.5a6 6 0 0 1-12 0c0-4.1 6-10.5 6-10.5z" /></svg>);
export const Well = ({ size, className }: P) => (<svg {...base(size, className)}><path d="M5 10h14M7 10v10h10V10M4 7l8-3 8 3" /><path d="M12 10v5" /></svg>);
export const Guard = ({ size, className }: P) => (<svg {...base(size, className)}><circle cx="12" cy="8" r="3.5" /><path d="M5 20a7 7 0 0 1 14 0M8.5 5.5h7" /></svg>);
export const Cctv = ({ size, className }: P) => (<svg {...base(size, className)}><path d="M3 8l13-3 1.5 5L4.5 13z" /><path d="M10 12l1 4h-3M17 9l3-1M5 13v6" /></svg>);
export const Dumbbell = ({ size, className }: P) => (<svg {...base(size, className)}><path d="M6 8v8M3.5 10v4M18 8v8M20.5 10v4M6 12h12" /></svg>);
export const Waves = ({ size, className }: P) => (<svg {...base(size, className)}><path d="M3 9c1.5 0 1.5-1.5 3-1.5S7.5 9 9 9s1.5-1.5 3-1.5S13.5 9 15 9s1.5-1.5 3-1.5S19.5 9 21 9M3 14c1.5 0 1.5-1.5 3-1.5s1.5 1.5 3 1.5 1.5-1.5 3-1.5 1.5 1.5 3 1.5 1.5-1.5 3-1.5 1.5 1.5 3 1.5M3 19c1.5 0 1.5-1.5 3-1.5s1.5 1.5 3 1.5 1.5-1.5 3-1.5 1.5 1.5 3 1.5 1.5-1.5 3-1.5 1.5 1.5 3 1.5" /></svg>);
export const Gate = ({ size, className }: P) => (<svg {...base(size, className)}><path d="M4 21V6M20 21V6M4 9h16M4 15h16M9 9v6M14 9v6" /></svg>);
export const Flame = ({ size, className }: P) => (<svg {...base(size, className)}><path d="M12 21a6 6 0 0 0 6-6c0-3.5-2.5-5.5-3.5-8-1 2-2.5 3-2.5 3S11 6 9 3c0 3.5-3 6-3 11a6 6 0 0 0 6 7z" /></svg>);
export const Balcony = ({ size, className }: P) => (<svg {...base(size, className)}><path d="M4 12h16M5 12v8M9.5 12v8M14.5 12v8M19 12v8M4 20h16" /><path d="M7 12V5h10v7" /></svg>);
export const User = ({ size, className }: P) => (<svg {...base(size, className)}><circle cx="12" cy="8" r="3.5" /><path d="M5 20a7 7 0 0 1 14 0" /></svg>);
export const Users = ({ size, className }: P) => (<svg {...base(size, className)}><circle cx="9" cy="8" r="3" /><path d="M3.5 19a5.5 5.5 0 0 1 11 0M15.5 5.2a3 3 0 0 1 0 5.6M17 13.6a5.5 5.5 0 0 1 3.5 5.4" /></svg>);
export const Briefcase = ({ size, className }: P) => (<svg {...base(size, className)}><rect x="3.5" y="7" width="17" height="12" rx="2" /><path d="M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7M3.5 12h17" /></svg>);
export const Globe = ({ size, className }: P) => (<svg {...base(size, className)}><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.5 2.6 3.5 5.6 3.5 9s-1 6.4-3.5 9c-2.5-2.6-3.5-5.6-3.5-9s1-6.4 3.5-9z" /></svg>);
export const Expand = ({ size, className }: P) => (<svg {...base(size, className)}><path d="M14 4h6v6M10 20H4v-6M20 4l-6.5 6.5M4 20l6.5-6.5" /></svg>);
