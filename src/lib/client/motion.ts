// The person asked their phone for less motion (Settings → Accessibility). CSS animations already stop
// (globals.css); JavaScript motion checks this too.
export function reducedMotion(): boolean {
  return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

export function scrollBehavior(): ScrollBehavior {
  return reducedMotion() ? "auto" : "smooth";
}
