// The guided 3D walkthrough shoot (Part 11): every room is filmed twice, once at waist height and once at
// chest height, walking slowly along the walls with the phone pointing into the room.
// Pure (no imports) so the browser, the server and the tests can all use it.
//
// Why two heights: a 3D model needs to see each surface from more than one place. The 3D test (labs/3d-test)
// joined only the parts of the walk that were slow, upright and seen from several angles.

export type PassKey = "waist" | "chest";
export const PASS_ORDER: PassKey[] = ["waist", "chest"];

export type PassGuide = {
  key: PassKey;
  step: string; // "Pass 1 of 2"
  title: string;
  how: string; // what to do, in one or two short sentences
  pitchMin: number; // allowed front-back tilt (beta): 90 = straight ahead, more = pointing up
  pitchMax: number;
  pitchTarget: number;
};

export const PASSES: Record<PassKey, PassGuide> = {
  waist: {
    key: "waist", step: "Pass 1 of 2", title: "Waist height",
    how: "Hold the phone upright against your waist, screen facing you. Point it straight ahead or a little up.",
    pitchMin: 84, pitchMax: 108, pitchTarget: 95,
  },
  chest: {
    key: "chest", step: "Pass 2 of 2", title: "Chest height",
    how: "Raise the phone to your chest, upright. Point it straight ahead or a little down.",
    pitchMin: 70, pitchMax: 94, pitchTarget: 82,
  },
};

export function isPass(v: unknown): v is PassKey {
  return v === "waist" || v === "chest";
}

// ---------- Lining up before recording ----------

export type Align = "ok" | "sideways" | "lean_left" | "lean_right" | "too_low" | "too_high" | "unknown";
export const LEAN_MAX = 10; // degrees of left-right lean allowed (gamma)

export type Alignment = { state: Align; tip: string | null; x: number; y: number }; // x, y: bubble position, -1..1

const clamp1 = (v: number) => Math.max(-1, Math.min(1, v));

// Where the phone is pointing compared with what this pass needs. Sideways first, then lean, then tilt.
export function alignment(beta: number | null, gamma: number | null, pass: PassKey): Alignment {
  if (beta === null || gamma === null) return { state: "unknown", tip: null, x: 0, y: 0 };
  const g = PASSES[pass];
  const x = clamp1(gamma / (LEAN_MAX * 2));
  const y = clamp1((beta - g.pitchTarget) / 20);
  if (Math.abs(gamma) > 50) return { state: "sideways", tip: "Turn the phone upright, like a portrait photo.", x, y };
  if (gamma > LEAN_MAX) return { state: "lean_right", tip: "Straighten the phone: it leans to the right.", x, y };
  if (gamma < -LEAN_MAX) return { state: "lean_left", tip: "Straighten the phone: it leans to the left.", x, y };
  if (beta < g.pitchMin) return { state: "too_low", tip: "Tilt the top of the phone towards you: the camera points at the floor.", x, y };
  if (beta > g.pitchMax) return { state: "too_high", tip: "Tilt the top of the phone away: the camera points at the ceiling.", x, y };
  return { state: "ok", tip: null, x, y };
}

// ---------- How much of the room has been seen ----------

export const COVER_SLICES = 24; // 15° each

// Which 15° directions the camera has pointed at.
export function coverageSlices(headings: (number | null)[]): Set<number> {
  const s = new Set<number>();
  for (const h of headings) if (h !== null && Number.isFinite(h)) s.add(Math.floor((((h % 360) + 360) % 360) / (360 / COVER_SLICES)));
  return s;
}

export function coveragePct(headings: (number | null)[]): number {
  return Math.round((coverageSlices(headings).size / COVER_SLICES) * 100);
}

// Small rooms can't be walked all the way round: a bathroom shot from the door sees about half.
const SMALL_ROOMS = new Set(["bathroom", "pooja", "utility", "entrance", "balcony"]);
export function minCoverage(roomType: string): number {
  return SMALL_ROOMS.has(roomType) ? 45 : 75;
}

export const MIN_SECONDS = 15;
export const AUTO_STOP_SECONDS = 20; // stop by itself once the room is covered and at least this long
export const MAX_SECONDS = 60;

export function shouldAutoStop(seconds: number, coverage: number, roomType: string): boolean {
  if (seconds >= MAX_SECONDS) return true;
  const enough = Math.min(95, minCoverage(roomType) + 20);
  return seconds >= AUTO_STOP_SECONDS && coverage >= enough;
}

// ---------- The camera ----------

export type CameraSettings = { width: number | null; height: number | null; frameRate: number | null };
export type CameraCheck = { ok: boolean; label: string; issue: string | null };

// 720p is the least a 3D model can use; 1080p at 30 fps is what we ask for.
export function cameraCheck(s: CameraSettings): CameraCheck {
  const long = Math.max(s.width ?? 0, s.height ?? 0);
  const short = Math.min(s.width ?? 0, s.height ?? 0);
  if (!long) return { ok: false, label: "Camera not ready", issue: "The camera hasn't started yet." };
  const fps = s.frameRate ? Math.round(s.frameRate) : null;
  const label = `${short}p${fps ? ` · ${fps} fps` : ""}`;
  if (short < 720) return { ok: false, label, issue: "Your camera is giving a low-quality picture. Close other apps using the camera, then try again." };
  if (fps !== null && fps < 24) return { ok: false, label, issue: "The video is too jerky (under 24 frames a second). Close other apps and try again." };
  return { ok: true, label, issue: null };
}

// ---------- Judging a take ----------

// One reading every quarter second while recording.
export type PassTick = {
  heading: number | null;
  pace: "still" | "good" | "fast" | "unknown";
  upright: boolean | null; // null = no sensor reading
  aligned: boolean | null; // at the right tilt for this pass
  dark: boolean | null;
};

export type PassReport = {
  pass: PassKey;
  seconds: number;
  coveragePct: number;
  fastPct: number;
  uprightPct: number;
  alignedPct: number;
  darkPct: number;
  shortSide: number;
  sensors: boolean;
  gallery?: boolean; // picked from the phone's gallery, not filmed in the app (never counts for Verified)
};

const pct = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0);

export function summarizePass(pass: PassKey, ticks: PassTick[], seconds: number, shortSide: number): PassReport {
  const judged = ticks.filter((t) => t.pace !== "unknown");
  const up = ticks.filter((t) => t.upright !== null);
  const al = ticks.filter((t) => t.aligned !== null);
  const lit = ticks.filter((t) => t.dark !== null);
  return {
    pass,
    seconds: Math.round(seconds),
    coveragePct: coveragePct(ticks.map((t) => t.heading)),
    fastPct: pct(judged.filter((t) => t.pace === "fast").length, judged.length),
    uprightPct: up.length ? pct(up.filter((t) => t.upright).length, up.length) : 100,
    alignedPct: al.length ? pct(al.filter((t) => t.aligned).length, al.length) : 100,
    darkPct: pct(lit.filter((t) => t.dark).length, lit.length),
    shortSide,
    sensors: judged.length > 0,
  };
}

export type PassCheck = { key: string; ok: boolean; label: string; fix: string | null };
export type PassVerdict = { good: boolean; score: number; canKeep: boolean; checks: PassCheck[] };

// Good shot, or retake? Every check must pass for "good". A take scoring 60+ can still be kept on purpose.
// Phones without motion sensors skip the coverage, pace and tilt checks (they can't be measured).
export function judgePass(r: PassReport, roomType: string): PassVerdict {
  const need = minCoverage(roomType);
  const where = r.pass === "waist" ? "at your waist" : "at your chest";
  const checks: PassCheck[] = [
    { key: "length", ok: r.seconds >= MIN_SECONDS, label: `${r.seconds} s of video`, fix: `Film for at least ${MIN_SECONDS} seconds, walking slowly along the walls.` },
    { key: "quality", ok: r.shortSide >= 720, label: r.shortSide ? `${r.shortSide}p picture` : "Picture size unknown", fix: "The picture was low quality. Close other camera apps and try again." },
    { key: "light", ok: r.darkPct <= 20, label: r.darkPct <= 20 ? "Bright enough" : `Too dark ${r.darkPct}% of the time`, fix: "Switch on all the lights and open the curtains." },
  ];
  if (r.sensors) {
    checks.push(
      { key: "coverage", ok: r.coveragePct >= need, label: `${r.coveragePct}% of the room seen`, fix: "Part of the room was missed. Walk all the way round, pointing the phone into the room." },
      { key: "pace", ok: r.fastPct <= 20, label: r.fastPct <= 20 ? "Good, slow pace" : `Too fast ${r.fastPct}% of the time`, fix: "Take small, slow steps and turn gently." },
      { key: "upright", ok: r.uprightPct >= 90, label: r.uprightPct >= 90 ? "Held upright" : `Upright only ${r.uprightPct}% of the time`, fix: "Keep the phone upright the whole way. Never turn it sideways." },
      { key: "height", ok: r.alignedPct >= 70, label: r.alignedPct >= 70 ? `Held ${where}` : `Right angle only ${r.alignedPct}% of the time`, fix: `Keep the phone ${where}, pointing into the room, not at the floor or ceiling.` },
    );
  }
  const weights: Record<string, number> = { length: 15, quality: 15, light: 15, coverage: 20, pace: 15, upright: 10, height: 10 };
  const total = checks.reduce((n, c) => n + weights[c.key], 0);
  const got = checks.reduce((n, c) => n + (c.ok ? weights[c.key] : 0), 0);
  const score = Math.round((got / total) * 100);
  const good = checks.every((c) => c.ok);
  return { good, score, canKeep: !good && score >= 60 && r.seconds >= MIN_SECONDS, checks: checks.map((c) => (c.ok ? { ...c, fix: null } : c)) };
}

// Server side: the report a phone sends is shown to the owner and our team, never trusted for the badge.
// Keep only known numeric fields, within range.
export function cleanReport(v: unknown): PassReport | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (!isPass(o.pass)) return null;
  const n = (x: unknown, max: number) => (typeof x === "number" && Number.isFinite(x) ? Math.max(0, Math.min(max, Math.round(x))) : 0);
  return {
    pass: o.pass, seconds: n(o.seconds, 600), coveragePct: n(o.coveragePct, 100), fastPct: n(o.fastPct, 100),
    uprightPct: n(o.uprightPct, 100), alignedPct: n(o.alignedPct, 100), darkPct: n(o.darkPct, 100),
    shortSide: n(o.shortSide, 10000), sensors: o.sensors === true, gallery: o.gallery === true,
  };
}

// A video picked from the phone's gallery (Part 17): we know its length and size, and the phone samples frames
// for light. There are no motion sensors, so coverage, pace and tilt can't be judged (judgePass skips them).
export function galleryReport(pass: PassKey, meta: { seconds: number; width: number; height: number; darkPct: number }): PassReport {
  return {
    pass, seconds: Math.round(meta.seconds), coveragePct: 0, fastPct: 0, uprightPct: 100, alignedPct: 100,
    darkPct: Math.round(meta.darkPct), shortSide: Math.min(meta.width, meta.height), sensors: false, gallery: true,
  };
}
