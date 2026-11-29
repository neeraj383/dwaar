// Small line icons used across the app (24px grid, currentColor).
type P = { size?: number };
const base = (size = 18) => ({ width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true });

export const ShieldCheck = ({ size }: P) => (<svg {...base(size)}><path d="M12 3l7 3v5c0 4.5-3 8.3-7 10-4-1.7-7-5.5-7-10V6l7-3z" /><path d="M9 12l2 2 4-4" /></svg>);
export const Warning = ({ size }: P) => (<svg {...base(size)}><path d="M12 4l9 16H3l9-16z" /><path d="M12 10v4M12 17.5v.01" /></svg>);
export const Pin = ({ size }: P) => (<svg {...base(size)}><path d="M12 21s-7-6.3-7-11.5A7 7 0 0 1 19 9.5C19 14.7 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.5" /></svg>);
export const Spin360 = ({ size }: P) => (<svg {...base(size)}><ellipse cx="12" cy="12" rx="9" ry="4" /><path d="M16 15.5l2.5 1L17 19" /><path d="M12 4v4" /></svg>);
export const Calendar = ({ size }: P) => (<svg {...base(size)}><rect x="3.5" y="5" width="17" height="15" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /></svg>);
export const Chat = ({ size }: P) => (<svg {...base(size)}><path d="M4 5h16v11H9l-5 4V5z" /></svg>);
export const Info = ({ size }: P) => (<svg {...base(size)}><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8v.01" /></svg>);
export const Lock = ({ size }: P) => (<svg {...base(size)}><rect x="5" y="10.5" width="14" height="10" rx="2" /><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" /></svg>);
export const Camera = ({ size }: P) => (<svg {...base(size)}><path d="M4 8h3l2-3h6l2 3h3v11H4V8z" /><circle cx="12" cy="13" r="3.5" /></svg>);
export const Bed = ({ size }: P) => (<svg {...base(size)}><path d="M3 18v-7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v7M3 15h18M3 18v2M21 18v2" /><path d="M7 9V7a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v2" /></svg>);
export const Sofa = ({ size }: P) => (<svg {...base(size)}><path d="M5 11V8a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v3" /><path d="M3 13a2 2 0 0 1 4 0v2h10v-2a2 2 0 0 1 4 0v4H3v-4zM6 17v2M18 17v2" /></svg>);
export const Area = ({ size }: P) => (<svg {...base(size)}><rect x="4" y="4" width="16" height="16" rx="2" /><path d="M4 9h3M4 14h2M9 4v3M14 4v2" /></svg>);
export const Sparkle = ({ size }: P) => (<svg {...base(size)}><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3z" /></svg>);
// Part 21: the category row and photo gallery.
export const Paw = ({ size }: P) => (<svg {...base(size)}><circle cx="7" cy="10" r="1.8" /><circle cx="11" cy="6.5" r="1.8" /><circle cx="15.5" cy="7" r="1.8" /><circle cx="18" cy="11" r="1.8" /><path d="M8 17c0-2.8 2-5 4.5-5s4.5 2.2 4.5 5c0 1.6-1.4 2.5-3 2-1-.3-2-.3-3 0-1.6.5-3-.4-3-2z" /></svg>);
export const Rupee = ({ size }: P) => (<svg {...base(size)}><path d="M7 5h10M7 9h10M7 5c5 0 7 1.5 7 4s-2 4-7 4l7 7" /></svg>);
export const Family = ({ size }: P) => (<svg {...base(size)}><circle cx="8" cy="7" r="2.5" /><circle cx="16" cy="7" r="2.5" /><circle cx="12" cy="13" r="2" /><path d="M4 20v-3a4 4 0 0 1 4-4M20 20v-3a4 4 0 0 0-4-4M9.5 20v-1.5a2.5 2.5 0 0 1 5 0V20" /></svg>);
export const Key = ({ size }: P) => (<svg {...base(size)}><circle cx="8" cy="15" r="4" /><path d="M11 12l8-8M16 7l2 2M14 9l2 2" /></svg>);
export const Grid = ({ size }: P) => (<svg {...base(size)}><rect x="4" y="4" width="7" height="7" rx="1.5" /><rect x="13" y="4" width="7" height="7" rx="1.5" /><rect x="4" y="13" width="7" height="7" rx="1.5" /><rect x="13" y="13" width="7" height="7" rx="1.5" /></svg>);
export const ChevronLeft = ({ size }: P) => (<svg {...base(size)}><path d="M15 5l-7 7 7 7" /></svg>);
export const ChevronRight = ({ size }: P) => (<svg {...base(size)}><path d="M9 5l7 7-7 7" /></svg>);
export const Search = ({ size }: P) => (<svg {...base(size)}><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4.2-4.2" /></svg>);
export const Home = ({ size }: P) => (<svg {...base(size)}><path d="M4 11l8-7 8 7" /><path d="M6 9.5V20h12V9.5" /><path d="M10 20v-5h4v5" /></svg>);
