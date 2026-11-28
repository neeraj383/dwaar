import { reducedMotion } from "./motion";

// A short burst of confetti for the big moments (Part 26): a visit booked, a home sent for review, a tour published.
// This file is tiny; the drawing code (confetti.ts) downloads only when a celebration actually happens. Nothing
// moves for people who asked for less motion. `from` is where the burst starts (usually the button pressed).
export function celebrate(from?: Element | null): void {
  if (typeof window === "undefined" || reducedMotion()) return;
  const r = from?.getBoundingClientRect();
  const x = r ? r.left + r.width / 2 : window.innerWidth / 2;
  const y = r ? r.top + r.height / 2 : window.innerHeight / 3;
  import("./confetti").then((m) => m.burst(x, y)).catch(() => { /* a celebration is never worth an error */ });
}
