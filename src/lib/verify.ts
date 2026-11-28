// The "Verified tour" rule. A tour is verified when most of its frames were shot inside our app,
// at the home (GPS near the listing's pin), and reached our server soon after they were taken.
// Pure (no imports) so tests can run it directly. The in-app flag alone is never enough:
// location and server timing must agree with it.

export const VERIFY_RULES = {
  minShare: 0.8, // share of frames that must pass
  maxDistanceM: 150, // from the listing's pin
  maxAccuracyAllowanceM: 100, // GPS accuracy we add to the distance, at most
  maxUploadDelayH: 48, // capture time to server receipt
  maxClockAheadMin: 10, // a phone clock slightly ahead of ours is fine
};

export type FrameProof = {
  inApp: boolean;
  distanceM: number | null;
  accuracyM: number | null;
  capturedAt: string | null;
  receivedAt: string | null;
};

export type Verdict = { verified: boolean; reason: string | null; capturedAt: string | null; passing: number; total: number };

type Fail = "app" | "gps" | "far" | "late";

function check(f: FrameProof): Fail | null {
  const r = VERIFY_RULES;
  if (!f.inApp) return "app";
  if (f.distanceM === null) return "gps";
  if (f.distanceM > r.maxDistanceM + Math.min(f.accuracyM ?? 0, r.maxAccuracyAllowanceM)) return "far";
  if (!f.capturedAt || !f.receivedAt) return "late";
  const delayMin = (Date.parse(f.receivedAt) - Date.parse(f.capturedAt)) / 60000;
  if (Number.isNaN(delayMin) || delayMin < -r.maxClockAheadMin || delayMin > r.maxUploadDelayH * 60) return "late";
  return null;
}

const REASONS: Record<Fail, string> = {
  app: "Most photos weren't taken inside the app.",
  gps: "Location was off while shooting, so we couldn't confirm the tour was shot at the home.",
  far: "The photos were taken more than 150 m from the home's map pin.",
  late: "The photos reached us more than 2 days after they were taken.",
};

export function verifyTour(frames: FrameProof[], hasPin: boolean): Verdict {
  if (!frames.length) return { verified: false, reason: "The tour has no photos.", capturedAt: null, passing: 0, total: 0 };
  if (!hasPin) return { verified: false, reason: "The home has no map pin to compare with.", capturedAt: null, passing: 0, total: frames.length };

  const fails: Record<Fail, number> = { app: 0, gps: 0, far: 0, late: 0 };
  const passed: FrameProof[] = [];
  for (const f of frames) {
    const fail = check(f);
    if (fail) fails[fail]++;
    else passed.push(f);
  }
  // The date we show: the latest capture among passing frames (or among all, if none passed).
  const pool = passed.length ? passed : frames;
  const capturedAt = pool.map((f) => f.capturedAt).filter((x): x is string => !!x).sort().pop() ?? null;

  if (passed.length / frames.length >= VERIFY_RULES.minShare) {
    return { verified: true, reason: null, capturedAt, passing: passed.length, total: frames.length };
  }
  const main = (Object.keys(fails) as Fail[]).sort((a, b) => fails[b] - fails[a])[0];
  return { verified: false, reason: REASONS[main], capturedAt, passing: passed.length, total: frames.length };
}
