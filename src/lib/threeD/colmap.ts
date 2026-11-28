import type { Walk, WalkStop } from "./walk.ts";
export type { Walk, WalkStop } from "./walk.ts";
export { stepFrom, typicalGap } from "./walk.ts";

// Reading COLMAP's result: where each frame's camera was, the quality gate for a room, and the viewer's first view.
// Pure (Buffer in, numbers out) so the tests can run it on made-up data.

export type Vec3 = [number, number, number];
export type CameraPose = { name: string; center: Vec3; forward: Vec3; down: Vec3 };
export type View = { position: Vec3; lookAt: Vec3; up: Vec3 };

// images.bin: uint64 count, then per image: uint32 id, 4 × double quaternion (w x y z), 3 × double translation,
// uint32 camera id, a zero-ended name, uint64 point count, and 24 bytes per point. The pose maps world → camera.
export function readImagesBin(buf: Buffer): CameraPose[] {
  const out: CameraPose[] = [];
  if (buf.length < 8) return out;
  const n = Number(buf.readBigUInt64LE(0));
  let o = 8;
  for (let i = 0; i < n; i++) {
    if (o + 64 > buf.length) throw new Error("images.bin is cut short");
    o += 4; // image id
    const qw = buf.readDoubleLE(o), qx = buf.readDoubleLE(o + 8), qy = buf.readDoubleLE(o + 16), qz = buf.readDoubleLE(o + 24);
    const tx = buf.readDoubleLE(o + 32), ty = buf.readDoubleLE(o + 40), tz = buf.readDoubleLE(o + 48);
    o += 56 + 4; // quaternion, translation, camera id
    const end = buf.indexOf(0, o);
    if (end < 0) throw new Error("images.bin has a name without an end");
    const name = buf.toString("utf8", o, end);
    o = end + 1;
    const points = Number(buf.readBigUInt64LE(o));
    o += 8 + points * 24;
    const R = rotation(qw, qx, qy, qz);
    // Camera centre C = -Rᵀt; the camera looks along +z and its "down" is +y, both turned into world directions.
    const center: Vec3 = [
      -(R[0][0] * tx + R[1][0] * ty + R[2][0] * tz),
      -(R[0][1] * tx + R[1][1] * ty + R[2][1] * tz),
      -(R[0][2] * tx + R[1][2] * ty + R[2][2] * tz),
    ];
    out.push({ name, center, forward: [R[2][0], R[2][1], R[2][2]], down: [R[1][0], R[1][1], R[1][2]] });
  }
  return out;
}

function rotation(w: number, x: number, y: number, z: number): number[][] {
  const len = Math.hypot(w, x, y, z) || 1;
  [w, x, y, z] = [w / len, x / len, y / len, z / len];
  return [
    [1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y)],
    [2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x)],
    [2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)],
  ];
}

const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
const norm = (a: Vec3): Vec3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const dist = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const round = (a: Vec3): Vec3 => a.map((v) => Math.round(v * 1000) / 1000 + 0) as Vec3; // + 0 turns -0 into 0

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// The room's up (Part 19). People film a room looking roughly level, so the camera directions lie close to one flat
// plane: up is the direction they are flattest against (the smallest spread of the directions). Its sign comes from
// the phones' own up. The phones' average up alone is skewed when a video mixes upright and sideways holds (the lab
// hall leaned about 30°). If the directions don't spread enough to show a plane (all facing one way), the phones'
// average up is used, made square to that one direction.
export function roomUpOf(poses: CameraPose[]): Vec3 {
  const phoneUp = norm(scale(poses.reduce((s, p) => add(s, p.down), [0, 0, 0] as Vec3), -1));
  const m = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (const p of poses) {
    const f = norm(p.forward);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) m[i][j] += f[i] * f[j] / poses.length;
  }
  const { values, vectors } = eigen3(m); // largest first
  if (values[1] < 0.05) {
    const f = vectors[0];
    const l = add(phoneUp, scale(f, -dot(phoneUp, f)));
    return Math.hypot(...l) > 0.2 ? norm(l) : phoneUp;
  }
  const n = dot(vectors[2], phoneUp) >= 0 ? vectors[2] : scale(vectors[2], -1);
  // Views that only tilt up and down (never turning) span a vertical plane instead: then trust the phones.
  if (dot(n, phoneUp) < Math.cos((60 * Math.PI) / 180)) {
    const l = add(phoneUp, scale(vectors[0], -dot(phoneUp, vectors[0])));
    return Math.hypot(...l) > 0.2 ? norm(l) : phoneUp;
  }
  // Second step: the plane is only roughly level (people look a little down). The phones that were held upright
  // (their up within 30° of it) know the true vertical: average just those. On the lab hall only 19 of 90 frames
  // were upright, and this levelled the picture (the plane alone left it about 10° rolled).
  const upright = poses.filter((p) => dot(norm(scale(p.down, -1)), n) > Math.cos((30 * Math.PI) / 180));
  if (upright.length >= 8) return norm(scale(upright.reduce((s, p) => add(s, norm(p.down)), [0, 0, 0] as Vec3), -1));
  return n;
}

// Eigenvalues and unit eigenvectors of a symmetric 3×3 matrix (Jacobi rotations), largest value first.
function eigen3(a0: number[][]): { values: number[]; vectors: Vec3[] } {
  const a = a0.map((r) => [...r]);
  const v = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let sweep = 0; sweep < 50; sweep++) {
    let off = 0;
    for (let p = 0; p < 3; p++) for (let q = p + 1; q < 3; q++) off += a[p][q] * a[p][q];
    if (off < 1e-20) break;
    for (let p = 0; p < 3; p++) for (let q = p + 1; q < 3; q++) {
      if (Math.abs(a[p][q]) < 1e-15) continue;
      const theta = (a[q][q] - a[p][p]) / (2 * a[p][q]);
      const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
      const c = 1 / Math.sqrt(t * t + 1), sn = t * c;
      for (let k = 0; k < 3; k++) {
        const akp = a[k][p], akq = a[k][q];
        a[k][p] = c * akp - sn * akq; a[k][q] = sn * akp + c * akq;
      }
      for (let k = 0; k < 3; k++) {
        const apk = a[p][k], aqk = a[q][k];
        a[p][k] = c * apk - sn * aqk; a[q][k] = sn * apk + c * aqk;
      }
      for (let k = 0; k < 3; k++) {
        const vkp = v[k][p], vkq = v[k][q];
        v[k][p] = c * vkp - sn * vkq; v[k][q] = sn * vkp + c * vkq;
      }
    }
  }
  const order = [0, 1, 2].sort((i, j) => a[j][j] - a[i][i]);
  return { values: order.map((i) => a[i][i]), vectors: order.map((i) => [v[0][i], v[1][i], v[2][i]] as Vec3) };
}

// First view: exactly what one real frame saw, so it's never inside a smear. Of the frames shot nearest the
// middle of the walk (the closest 30%), take the one facing most level (least towards floor or ceiling,
// judged against the room's average up), and use that frame's own up so the picture isn't rolled.
// (Tested on the lab hall: an averaged up and the single nearest frame gave a smeared, tilted start.)
export function firstView(poses: CameraPose[]): View | null {
  if (!poses.length) return null;
  const mid = scale(poses.reduce((s, p) => add(s, p.center), [0, 0, 0] as Vec3), 1 / poses.length);
  const roomUp = roomUpOf(poses);
  const near = [...poses].sort((a, b) => dist(a.center, mid) - dist(b.center, mid)).slice(0, Math.max(1, Math.ceil(poses.length * 0.3)));
  // The frame nearest the middle that looks within 10° of level (near is sorted nearest first); if none, the most
  // level one. (Picking the single most level frame could land at the edge of the joined part, in a smear.)
  const tilt = (p: CameraPose) => Math.abs(dot(norm(p.forward), roomUp));
  const start = near.find((p) => tilt(p) < Math.sin((10 * Math.PI) / 180)) ?? near.reduce((best, p) => (tilt(p) < tilt(best) ? p : best), near[0]);
  // Up = the room's up, made square to where we look, so the picture is level even if that one frame was
  // rolled (tested on the lab hall: the frame's own up left the room tilted about 40°). Falls back to the
  // frame's own up if the room's up points along the view.
  const f = norm(start.forward);
  const level = add(roomUp, scale(f, -dot(roomUp, f)));
  const up = Math.hypot(...level) > 0.2 ? norm(level) : norm(scale(start.down, -1));
  return { position: round(start.center), lookAt: round(add(start.center, f)), up: round(up) };
}

export const MIN_JOINED_FRAMES = 25;
// 12%: the lab hall (a compressed WhatsApp clip) joined 15% and was recognisable near the walked path.
export const MIN_JOINED_SHARE = 0.12;

// Did enough of the room join into one piece? COLMAP may split a walk; we train only the biggest piece.
export function joinVerdict(totalFrames: number, pieces: number[]): { ok: boolean; biggest: number; reason: string | null } {
  const biggest = pieces.length ? Math.max(...pieces) : 0;
  if (biggest >= MIN_JOINED_FRAMES && biggest >= totalFrames * MIN_JOINED_SHARE) return { ok: true, biggest, reason: null };
  const pct = totalFrames ? Math.round((biggest / totalFrames) * 100) : 0;
  return {
    ok: false,
    biggest,
    reason: biggest === 0
      ? "We couldn't work out where the camera was. Shoot again with more light, walking slowly along the walls."
      : `Only ${biggest} of ${totalFrames} frames (${pct}%) joined up. Shoot again more slowly, with the phone upright and pointing into the room. Avoid mirrors and bare walls.`,
  };
}

// ── Street View-style walking (Part 19) ─────────────────────────────────────────────────────────────────────────
// The places the owner actually stood become "stops" a renter can step between, like Street View. The 3D is only
// sharp near the filmed path, so walking along it keeps every view convincing.
export const MAX_STOPS = 40;
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const r4 = (v: number) => Math.round(v * 10_000) / 10_000 + 0;

// COLMAP has no metres, so stops are spaced by the room's own size: about a tenth of its longest side (≈ 0.4 m in a
// 4 m room), never more than MAX_STOPS. Frames are taken in filming order (by name), and a frame closer than the
// spacing to a stop already chosen is skipped, so the waist and chest passes don't double up.
export function walkStops(poses: CameraPose[]): Walk | null {
  if (poses.length < 2) return null;
  const view = firstView(poses);
  if (!view) return null;
  const up = norm(view.up);
  const level = (v: Vec3): Vec3 | null => { const l = sub(v, scale(up, dot(v, up))); return Math.hypot(...l) > 1e-6 ? norm(l) : null; };
  const ahead = level(sub(view.lookAt, view.position)) ?? level(poses[0].forward) ?? [0, 0, 1];
  const right = norm(cross(ahead, up));
  const ordered = [...poses].sort((a, b) => String(a.name ?? "").localeCompare(String(b.name ?? ""), "en", { numeric: true }));
  // The floor plan: x to the right of the first view, y towards it (so the first view faces up on the map).
  const plan = ordered.map((p) => [dot(p.center, right), -dot(p.center, ahead)] as [number, number]);
  const xs = plan.map((q) => q[0]), ys = plan.map((q) => q[1]);
  const extent = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) || 1;

  const firstIdx = ordered.reduce((b, p, i) => (dist(p.center, view.position) < dist(ordered[b].center, view.position) ? i : b), 0);
  let spacing = extent / 10;
  let chosen: number[] = [];
  for (let tries = 0; tries < 12; tries++) {
    // The first view's own frame is always a stop, and the walk starts there: standing exactly where a real photo
    // was taken (a nearby stop looking the first view's way could be inside a smear).
    chosen = [firstIdx];
    for (let i = 0; i < ordered.length; i++) {
      if (chosen.every((j) => dist(ordered[i].center, ordered[j].center) >= spacing)) chosen.push(i);
    }
    if (chosen.length <= MAX_STOPS) break;
    spacing *= 1.25;
  }
  const cx = (Math.max(...xs) + Math.min(...xs)) / 2, cy = (Math.max(...ys) + Math.min(...ys)) / 2;
  const stops: WalkStop[] = chosen.map((i) => ({
    p: round4(ordered[i].center),
    // The frame's real direction, tilt included: the 3D only matches what that camera actually looked at.
    f: round4(norm(ordered[i].forward)),
    // Centred in a 0–1 square with a 10% margin, the same scale both ways so the shape isn't stretched.
    m: [r4(0.5 + ((plan[i][0] - cx) / extent) * 0.8), r4(0.5 + ((plan[i][1] - cy) / extent) * 0.8)],
  }));
  return { up: round4(up), ax: round4(right), ay: round4(scale(ahead, -1)), stops, start: 0 };
}

function round4(a: Vec3): Vec3 { return [r4(a[0]), r4(a[1]), r4(a[2])]; }


// ── Weak spots (2026-11-23) ─────────────────────────────────────────────────────────────────────────────────────────
// How good each stop looks: the sharp detail it sees in the direction it was filmed. Counted from the model itself
// (.splat: 32 bytes a splat, position then scale), so it works for every finished model: small solid splats within
// 35° of the stop's facing and 6 stop gaps away, weighted by opacity. Pure and unit-tested.
export function spotScores(splat: Buffer, stops: WalkStop[], gap: number): number[] {
  const cos = Math.cos((35 * Math.PI) / 180), far = 6 * gap, sharp = 0.08 * gap;
  const scores = stops.map(() => 0);
  for (let o = 0; o + 32 <= splat.length; o += 32) {
    const s = Math.max(splat.readFloatLE(o + 12), splat.readFloatLE(o + 16), splat.readFloatLE(o + 20));
    if (!(s < sharp)) continue;
    const x = splat.readFloatLE(o), y = splat.readFloatLE(o + 4), z = splat.readFloatLE(o + 8), a = splat[o + 27] / 255;
    for (let k = 0; k < stops.length; k++) {
      const st = stops[k];
      const dx = x - st.p[0], dy = y - st.p[1], dz = z - st.p[2];
      const d = Math.hypot(dx, dy, dz);
      if (d < 1e-6 || d > far) continue;
      if ((dx * st.f[0] + dy * st.f[1] + dz * st.f[2]) / d >= cos) scores[k] += a;
    }
  }
  return scores;
}

// Leaves out stops that see under 35% of the typical stop's sharp detail (on the lab hall: a black void at 2%, while
// the clear views scored 100–186%). The first stop (the start) always stays.
export const WEAK_SPOT_SHARE = 0.35;
export function withoutWeakSpots(walk: Walk, scores: number[]): Walk {
  if (scores.length !== walk.stops.length || walk.stops.length < 3) return walk;
  const median = [...scores].sort((a, b) => a - b)[Math.floor(scores.length / 2)];
  if (!(median > 0)) return walk;
  const stops = walk.stops.filter((_, i) => i === walk.start || scores[i] >= median * WEAK_SPOT_SHARE);
  return { ...walk, stops, start: stops.indexOf(walk.stops[walk.start]) };
}

// How bright each stop's view is (2026-11-25): everything within 35° of its facing and 6 gaps away, each splat counted
// by how much it covers (opacity × size²), averaged as brightness 0–1. Pure and unit-tested.
export function spotLight(splat: Buffer, stops: WalkStop[], gap: number): number[] {
  const cos = Math.cos((35 * Math.PI) / 180), far = 6 * gap;
  const sum = stops.map(() => 0), lit = stops.map(() => 0);
  for (let o = 0; o + 32 <= splat.length; o += 32) {
    const s = Math.max(splat.readFloatLE(o + 12), splat.readFloatLE(o + 16), splat.readFloatLE(o + 20));
    const cover = (splat[o + 27] / 255) * s * s;
    if (!(cover > 0)) continue;
    const x = splat.readFloatLE(o), y = splat.readFloatLE(o + 4), z = splat.readFloatLE(o + 8);
    const lum = (0.2126 * splat[o + 24] + 0.7152 * splat[o + 25] + 0.0722 * splat[o + 26]) / 255;
    for (let k = 0; k < stops.length; k++) {
      const st = stops[k];
      const dx = x - st.p[0], dy = y - st.p[1], dz = z - st.p[2];
      const d = Math.hypot(dx, dy, dz);
      if (d < 1e-6 || d > far) continue;
      if ((dx * st.f[0] + dy * st.f[1] + dz * st.f[2]) / d < cos) continue;
      sum[k] += cover;
      lit[k] += cover * lum;
    }
  }
  return sum.map((s, k) => (s > 0 ? lit[k] / s : 0));
}

// Start on the clearest spot (2026-11-24): the stop that sees the most sharp detail. "The frame nearest the middle
// of the walk" can land on a corner that barely joined (on the rebuilt lab hall: a smeared kitchen corner).
// Only stops whose view isn't dark can start (2026-11-25, `light` from spotLight): a dark corner can be packed with tiny
// dark splats and out-count the lit room (the villa's living room: 1,488 against a median of 42, looking at a dark
// blur). A view under 60% as bright as the brightest stop's isn't chosen.
// Returns the walk with that stop first, and the view from it (its real facing, up made square to it).
export const DARK_START_SHARE = 0.6;
export function startOnBestSpot(walk: Walk, scores: number[], light?: number[]): { walk: Walk; view: View } | null {
  if (!walk.stops.length || scores.length !== walk.stops.length) return null;
  const brightest = light && light.length === scores.length ? Math.max(...light) : 0;
  const ok = (i: number) => !(brightest > 0) || light![i] >= brightest * DARK_START_SHARE;
  let best = -1;
  scores.forEach((s, i) => { if (ok(i) && (best < 0 || s > scores[best])) best = i; });
  if (best < 0) best = 0;
  const stops = [walk.stops[best], ...walk.stops.filter((_, i) => i !== best)];
  const s = stops[0];
  const f = norm(s.f);
  const level = add(walk.up, scale(f, -dot(walk.up, f)));
  const up = Math.hypot(...level) > 0.2 ? norm(level) : walk.up;
  return { walk: { ...walk, stops, start: 0 }, view: { position: s.p, lookAt: add(s.p, f), up: round(up) } };
}
