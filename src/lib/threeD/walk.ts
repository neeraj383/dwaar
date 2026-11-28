// Street View-style walking in a 3D room (Part 19): the shapes of the stops and the stepping maths. Pure and tiny,
// because the 3D viewer in the browser uses it (walkStops itself lives in colmap.ts, on the server).

export type Vec3 = [number, number, number];
export type WalkStop = { p: Vec3; f: Vec3; m: [number, number] }; // position, the direction that frame faced, spot on the mini-map (0–1)
// ax and ay: the world directions of the mini-map's x (right) and y (down the screen), to draw where the camera faces.
export type Walk = { up: Vec3; ax: Vec3; ay: Vec3; stops: WalkStop[]; start: number };


const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a: Vec3): Vec3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const dist = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

// The next stop when stepping "forward" along a direction: the nearest stop within 50° of it, not too far away
// (3 × the usual spacing). Null when there's nowhere to go that way.
export function stepFrom(walk: Walk, from: Vec3, dir: Vec3, maxDist: number): number | null {
  const d = (() => { const l = sub(dir, scale(walk.up, dot(dir, walk.up))); return Math.hypot(...l) > 1e-6 ? norm(l) : null; })();
  if (!d) return null;
  let best: number | null = null, bestD = Infinity;
  walk.stops.forEach((s, i) => {
    const v = sub(s.p, from);
    const flat = sub(v, scale(walk.up, dot(v, walk.up)));
    const len = Math.hypot(...flat);
    if (len < 1e-6 || len > maxDist) return;
    if (dot(scale(flat, 1 / len), d) < Math.cos((50 * Math.PI) / 180)) return;
    if (len < bestD) { best = i; bestD = len; }
  });
  return best;
}

// A sensible step length for this walk: the median gap between each stop and its nearest neighbour.
export function typicalGap(walk: Walk): number {
  const gaps = walk.stops.map((s, i) => Math.min(...walk.stops.filter((_, j) => j !== i).map((t) => dist(s.p, t.p)))).filter(Number.isFinite).sort((a, b) => a - b);
  return gaps.length ? gaps[Math.floor(gaps.length / 2)] : 1;
}
