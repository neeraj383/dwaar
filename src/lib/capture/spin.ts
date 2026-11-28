// The spin guide: the room is split into equal slices around the owner.
// A photo is kept when the phone points at the middle of an empty slice and is held steady.
// Pure (no imports) so tests can run it directly.

export const SEGMENTS = 15; // one photo every 24°
export const SEGMENT_DEG = 360 / SEGMENTS;
export const AIM_TOLERANCE_DEG = 6; // how close to the slice centre counts as "aimed"
export const MAX_SPEED_DEG_S = 35; // turning faster than this blurs photos
export const STEADY_DEG = 3; // movement allowed over the steadiness window
export const MIN_SPIN_FRAMES = 10; // fewer than this leaves visible gaps

// Smallest signed difference a - b in degrees, from -180 to 180.
export function angleDiff(a: number, b: number): number {
  return ((((a - b) % 360) + 540) % 360) - 180;
}

// Which slice the phone is pointing at, counted from where the spin started.
export function segmentAt(heading: number, start: number): number {
  const rel = (((heading - start) % 360) + 360 + SEGMENT_DEG / 2) % 360;
  return Math.floor(rel / SEGMENT_DEG) % SEGMENTS;
}

// How far (in degrees) the phone is from the centre of its slice.
export function offCentre(heading: number, start: number): number {
  const seg = segmentAt(heading, start);
  return Math.abs(angleDiff(heading, start + seg * SEGMENT_DEG));
}

export type HeadingSample = { t: number; heading: number }; // t in ms

// Turning speed in degrees per second over recent samples.
export function turnSpeed(samples: HeadingSample[]): number {
  if (samples.length < 2) return 0;
  const a = samples[0], b = samples[samples.length - 1];
  const dt = (b.t - a.t) / 1000;
  if (dt <= 0) return 0;
  let total = 0;
  for (let i = 1; i < samples.length; i++) total += Math.abs(angleDiff(samples[i].heading, samples[i - 1].heading));
  return total / dt;
}

// True when the phone hardly moved over the samples.
export function isSteady(samples: HeadingSample[]): boolean {
  if (samples.length < 2) return false;
  let min = 0, max = 0;
  const base = samples[0].heading;
  for (const s of samples) {
    const d = angleDiff(s.heading, base);
    min = Math.min(min, d);
    max = Math.max(max, d);
  }
  return max - min <= STEADY_DEG;
}

export type SpinDecision =
  | { action: "shoot"; segment: number }
  | { action: "wait"; reason: "too_fast" | "not_steady" | "aim" | "filled" | "tilt" };

// Decides, for the current moment, whether to take the next spin photo.
// tilt: the phone's front-back tilt (90 = upright in portrait). null when unknown.
export function spinDecision(
  heading: number, start: number, filled: ReadonlySet<number>, samples: HeadingSample[], tilt: number | null,
): SpinDecision {
  if (tilt !== null && Math.abs(tilt - 90) > 25) return { action: "wait", reason: "tilt" };
  if (turnSpeed(samples) > MAX_SPEED_DEG_S) return { action: "wait", reason: "too_fast" };
  const segment = segmentAt(heading, start);
  if (filled.has(segment)) return { action: "wait", reason: "filled" };
  if (offCentre(heading, start) > AIM_TOLERANCE_DEG) return { action: "wait", reason: "aim" };
  if (!isSteady(samples)) return { action: "wait", reason: "not_steady" };
  return { action: "shoot", segment };
}
