// Live coaching while filming: is the owner moving at a good pace, and is the phone upright?
// Pure (no imports) so tests can run it directly. The phone's sensors feed it samples (see client/sensors.ts).
//
// Why these two: in the 3D test (labs/3d-test) the walk broke into pieces where the camera turned fast or
// the phone was turned sideways. Slow, upright, steady footage is what makes tours (and later 3D) work.

export type MotionSample = {
  t: number; // ms
  heading: number | null; // degrees, which way the phone points (deviceorientation)
  beta: number | null; // front-back tilt: about 90 when the phone is held upright facing forward
  gamma: number | null; // left-right tilt: near 0 upright, near ±90 when turned sideways
  shake: number | null; // m/s², movement of the phone without gravity (devicemotion)
};

export type Pace = "still" | "good" | "fast" | "unknown";
export type Upright = "upright" | "tilted" | "sideways" | "unknown";

export const TURN_FAST_DEG_S = 35; // same limit as the spin guide: faster blurs frames
export const SHAKE_FAST = 2.6; // m/s² of hand movement: walking briskly or swinging the phone
export const SHAKE_STILL = 0.25; // below this (and not turning) the owner is standing still
export const TURN_STILL_DEG_S = 4;
export const WINDOW_MS = 1200; // judge the last 1.2 s

export type CoachState = {
  pace: Pace;
  turnDegPerSec: number | null;
  shake: number | null;
  upright: Upright;
  // 0–100 for the speed meter: 0 = standing still, ~50 = ideal, 100 = far too fast.
  meter: number;
  tip: string | null; // the one thing to fix right now, or null when all is well
};

function angleDiff(a: number, b: number): number {
  return ((a - b + 540) % 360) - 180;
}

// Degrees per second over the window, from the headings (wrap-around safe).
export function turnRate(samples: MotionSample[]): number | null {
  const h = samples.filter((s) => s.heading !== null);
  if (h.length < 2) return null;
  let total = 0;
  for (let i = 1; i < h.length; i++) total += Math.abs(angleDiff(h[i].heading!, h[i - 1].heading!));
  const secs = (h.at(-1)!.t - h[0].t) / 1000;
  return secs > 0 ? total / secs : null;
}

// Root-mean-square hand movement over the window.
export function shakeLevel(samples: MotionSample[]): number | null {
  const s = samples.filter((x) => x.shake !== null).map((x) => x.shake!);
  if (!s.length) return null;
  return Math.sqrt(s.reduce((a, v) => a + v * v, 0) / s.length);
}

// Upright = held like a portrait photo facing forward. Sideways = turned 90° (landscape) — the thing to avoid
// mid-shoot, because the whole video changes shape. Tilted = pointing at the floor or the ceiling.
export function uprightState(beta: number | null, gamma: number | null): Upright {
  if (beta === null || gamma === null) return "unknown";
  if (Math.abs(gamma) > 50) return "sideways";
  if (beta < 50 || beta > 130) return "tilted";
  return "upright";
}

export function coach(samples: MotionSample[], now = samples.at(-1)?.t ?? 0): CoachState {
  const win = samples.filter((s) => now - s.t <= WINDOW_MS);
  const turn = turnRate(win);
  const shake = shakeLevel(win);
  const last = win.at(-1);
  const upright = uprightState(last?.beta ?? null, last?.gamma ?? null);

  let pace: Pace = "unknown";
  if (turn !== null || shake !== null) {
    const fast = (turn ?? 0) > TURN_FAST_DEG_S || (shake ?? 0) > SHAKE_FAST;
    const still = (turn ?? 0) < TURN_STILL_DEG_S && (shake ?? 0) < SHAKE_STILL;
    pace = fast ? "fast" : still ? "still" : "good";
  }
  // Meter: whichever is closer to "too fast" decides, scaled so each limit sits at 75.
  const turnPart = turn === null ? 0 : (turn / TURN_FAST_DEG_S) * 75;
  const shakePart = shake === null ? 0 : (shake / SHAKE_FAST) * 75;
  const meter = Math.round(Math.max(0, Math.min(100, Math.max(turnPart, shakePart))));

  const tip =
    upright === "sideways" ? "Turn the phone back upright, like a portrait photo."
      : upright === "tilted" ? "Point the phone straight ahead, at chest height."
        : pace === "fast" ? (turn !== null && turn > TURN_FAST_DEG_S ? "Turn more slowly." : "Slow down. Small, smooth steps.")
          : null;
  return { pace, turnDegPerSec: turn === null ? null : Math.round(turn), shake: shake === null ? null : Math.round(shake * 10) / 10, upright, meter, tip };
}

export type PracticeResult = {
  seconds: number;
  goodPacePct: number; // share of judged time at a good pace (not too fast; standing still counts separately)
  fastPct: number;
  stillPct: number;
  uprightPct: number;
  darkPct: number;
  verdict: "ready" | "almost" | "practise";
  tips: string[];
};

// Scores a practice run from coach states taken at regular moments (with whether the picture was too dark).
export function scorePractice(states: { pace: Pace; upright: Upright; dark: boolean }[], seconds: number): PracticeResult {
  const judged = states.filter((s) => s.pace !== "unknown");
  const pct = (n: number, of: number) => (of ? Math.round((n / of) * 100) : 0);
  const good = pct(judged.filter((s) => s.pace === "good").length, judged.length);
  const fast = pct(judged.filter((s) => s.pace === "fast").length, judged.length);
  const still = pct(judged.filter((s) => s.pace === "still").length, judged.length);
  const up = states.filter((s) => s.upright !== "unknown");
  const upright = up.length ? pct(up.filter((s) => s.upright === "upright").length, up.length) : 100;
  const dark = pct(states.filter((s) => s.dark).length, states.length);

  const tips: string[] = [];
  if (fast > 15) tips.push("You moved too fast for part of it. Take small, slow steps and turn gently.");
  if (still > 50) tips.push("Keep moving: walk slowly along the walls so every part of the room is seen from a few angles.");
  if (upright < 85) tips.push("Keep the phone upright the whole time. Don't turn it sideways halfway.");
  if (dark > 30) tips.push("It's too dark. Switch on all the lights and open the curtains.");
  const verdict = !tips.length ? "ready" : tips.length === 1 && fast <= 30 && upright >= 70 ? "almost" : "practise";
  return { seconds, goodPacePct: good, fastPct: fast, stillPct: still, uprightPct: upright, darkPct: dark, verdict, tips };
}
