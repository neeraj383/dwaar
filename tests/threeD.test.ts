import { test } from "node:test";
import assert from "node:assert/strict";
import { firstView, joinVerdict, MAX_STOPS, readImagesBin, roomUpOf, spotLight, spotScores, startOnBestSpot, withoutWeakSpots, stepFrom, typicalGap, walkStops, type CameraPose } from "../src/lib/threeD/colmap.ts";
import { demoSplat, plyToSplat } from "../src/lib/threeD/splat.ts";

// A COLMAP images.bin with cameras at the given centres, all with the identity rotation (looking along +z).
function imagesBin(centres: [number, number, number][], points = 2): Buffer {
  const parts: Buffer[] = [];
  const head = Buffer.alloc(8);
  head.writeBigUInt64LE(BigInt(centres.length));
  parts.push(head);
  centres.forEach((c, i) => {
    const b = Buffer.alloc(4 + 32 + 24 + 4);
    b.writeUInt32LE(i + 1, 0);
    b.writeDoubleLE(1, 4); // qw = 1: no rotation
    // With no rotation, t = -C.
    b.writeDoubleLE(-c[0], 36); b.writeDoubleLE(-c[1], 44); b.writeDoubleLE(-c[2], 52);
    b.writeUInt32LE(1, 60);
    parts.push(b, Buffer.from(`f${i}.jpg\0`));
    const n = Buffer.alloc(8);
    n.writeBigUInt64LE(BigInt(points));
    parts.push(n, Buffer.alloc(points * 24));
  });
  return Buffer.concat(parts);
}

test("reads camera centres and directions from COLMAP's images.bin", () => {
  const poses = readImagesBin(imagesBin([[1, 2, 3], [4, 5, 6]]));
  assert.equal(poses.length, 2);
  assert.equal(poses[1].name, "f1.jpg");
  assert.deepEqual(poses[0].center.map((v) => Math.round(v * 1000) / 1000), [1, 2, 3]);
  assert.deepEqual(poses[0].forward, [0, 0, 1]);
  assert.deepEqual(poses[0].down, [0, 1, 0]);
  assert.throws(() => readImagesBin(imagesBin([[0, 0, 0]]).subarray(0, 30)), /cut short/);
  assert.deepEqual(readImagesBin(Buffer.alloc(0)), []);
});

test("the first view starts nearest the middle of the walk, facing its way, with the phone's up", () => {
  const v = firstView(readImagesBin(imagesBin([[0, 0, 0], [2, 0, 0], [1.1, 0, 0], [10, 0, 0]])))!;
  assert.deepEqual(v.position, [2, 0, 0]); // the middle is x = 3.275; the camera at 2 is closest
  assert.deepEqual(v.lookAt, [2, 0, 1]);
  assert.deepEqual(v.up, [0, -1, 0]);
  assert.equal(firstView([]), null);
});

test("the first view skips a frame tilted at the ceiling and uses the level frame's own up", () => {
  // All cameras at the origin except where noted; one near the middle is tilted 60° about x.
  const level = readImagesBin(imagesBin([[0, 0, 0], [0.2, 0, 0], [5, 0, 0], [-5, 0, 0]]));
  const half = (60 * Math.PI) / 360;
  const tilted = { ...level[0], name: "tilted", forward: [0, -Math.sin(2 * half), Math.cos(2 * half)] as [number, number, number], down: [0, Math.cos(2 * half), Math.sin(2 * half)] as [number, number, number] };
  const v = firstView([tilted, level[1], level[2], level[3]])!;
  assert.deepEqual(v.position, [0.2, 0, 0]); // the level frame, not the (nearer) tilted one
  assert.deepEqual(v.lookAt, [0.2, 0, 1]);
  assert.deepEqual(v.up, [0, -1, 0]);
});

test("the join gate: enough frames in one piece, or a reason the owner can act on", () => {
  assert.equal(joinVerdict(323, [47, 10]).ok, true); // 15%: the lab hall, recognisable near the path
  assert.equal(joinVerdict(323, [24]).ok, false); // too few frames
  const r = joinVerdict(400, [40]); // 10%
  assert.equal(r.ok, false);
  assert.match(r.reason!, /Only 40 of 400 frames \(10%\)/);
  assert.match(joinVerdict(100, []).reason!, /couldn't work out where the camera was/);
});

// A tiny binary PLY in Brush's layout: position, colour (f_dc), opacity (logit), scale (log), rotation.
function ply(rows: { x: number; opacity: number; scale: number }[]): Buffer {
  const names = ["x", "y", "z", "f_dc_0", "f_dc_1", "f_dc_2", "opacity", "scale_0", "scale_1", "scale_2", "rot_0", "rot_1", "rot_2", "rot_3"];
  const header = `ply\nformat binary_little_endian 1.0\nelement vertex ${rows.length}\n${names.map((n) => `property float ${n}`).join("\n")}\nend_header\n`;
  const body = Buffer.alloc(rows.length * names.length * 4);
  rows.forEach((r, i) => {
    const v = [r.x, 0, 1, 1, 0, -1, Math.log(r.opacity / (1 - r.opacity)), Math.log(r.scale), Math.log(r.scale), Math.log(r.scale), 2, 0, 0, 0];
    v.forEach((x, j) => body.writeFloatLE(x, (i * names.length + j) * 4));
  });
  return Buffer.concat([Buffer.from(header, "latin1"), body]);
}

test("PLY → .splat: 32 bytes a splat, invisible ones dropped, most visible first", () => {
  const r = plyToSplat(ply([{ x: 1, opacity: 0.5, scale: 0.01 }, { x: 2, opacity: 0.01, scale: 1 }, { x: 3, opacity: 0.9, scale: 0.1 }]));
  assert.equal(r.splatsIn, 3);
  assert.equal(r.splatsKept, 2);
  assert.equal(r.data.length, 64);
  assert.equal(Math.round(r.data.readFloatLE(0)), 3); // the big, solid splat comes first
  assert.equal(r.data[27], 230); // opacity 0.9 → 230/255
  assert.equal(r.data[28], 255); // rotation normalised: (1,0,0,0) → 255,128,128,128
  assert.equal(r.data[29], 128);
  assert.ok(r.data[24] > 128 && r.data[26] < 128, "colour from f_dc: red up, blue down");
  assert.throws(() => plyToSplat(Buffer.from("not a ply")), /Not a PLY/);
  const one = ply([{ x: 1, opacity: 0.5, scale: 1 }]);
  assert.throws(() => plyToSplat(one.subarray(0, one.length - 10)), /cut short/);
});

test("the demo file for test mode is a valid .splat", () => {
  const d = demoSplat(512);
  assert.equal(d.length % 32, 0);
  assert.equal(d.length / 32, 512);
});

// Poses of a walk: y is down (COLMAP style), the phone faces +z, frames named in filming order.
function walkPoses(centres: [number, number, number][]): CameraPose[] {
  return centres.map((c, i) => ({ name: `${String(i + 1).padStart(4, "0")}.jpg`, center: c, forward: [0, 0, 1], down: [0, 1, 0] }));
}

test("walking: stops along the filmed path, spaced out, the two passes not doubled", () => {
  // Two passes along the same 4-unit line (waist at y=0.3, chest at y=0), 40 frames each.
  const line = (y: number) => Array.from({ length: 40 }, (_, i) => [0, y, i * 0.1] as [number, number, number]);
  const walk = walkStops(walkPoses([...line(0.3), ...line(0)]))!;
  assert.ok(walk.stops.length >= 8 && walk.stops.length <= 12, `got ${walk.stops.length} stops`);
  for (let i = 0; i < walk.stops.length; i++) for (let j = i + 1; j < walk.stops.length; j++) {
    const a = walk.stops[i].p, b = walk.stops[j].p;
    assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) >= 0.39 - 1e-9);
  }
  for (const s of walk.stops) {
    assert.ok(s.m.every((v) => v >= 0.1 - 1e-9 && v <= 0.9 + 1e-9), "map spots inside the margin");
    assert.deepEqual(s.f, [0, 0, 1]); // level facing
  }
  assert.deepEqual(walk.up, [0, -1, 0]);
  // The start is the stop nearest the first view (the middle of the walk).
  const start = walk.stops[walk.start].p;
  assert.ok(Math.abs(start[2] - 1.95) < 0.5, `start at z=${start[2]}`);
  // On the map the first view faces up, so walking +z goes up the map (y gets smaller).
  const first = walk.stops.find((s) => s.p[2] === 0)!, last = walk.stops.reduce((a, b) => (b.p[2] > a.p[2] ? b : a));
  assert.ok(last.m[1] < first.m[1]);
});

test("walking: never more than 40 stops, and stepping finds the next stop ahead or behind", () => {
  const grid: [number, number, number][] = [];
  for (let x = 0; x < 30; x++) for (let z = 0; z < 30; z++) grid.push([x * 0.3, 0, z * 0.3]);
  assert.ok(walkStops(walkPoses(grid))!.stops.length <= MAX_STOPS);

  const walk = walkStops(walkPoses(Array.from({ length: 50 }, (_, i) => [0, 0, i * 0.1] as [number, number, number])))!;
  const gap = typicalGap(walk);
  assert.ok(gap > 0.4 && gap < 0.6, `gap ${gap}`);
  const here = walk.stops[walk.start].p;
  const fwd = stepFrom(walk, here, [0, 0, 1], gap * 3)!;
  const back = stepFrom(walk, here, [0, 0, -1], gap * 3)!;
  assert.ok(walk.stops[fwd].p[2] > here[2] && walk.stops[back].p[2] < here[2]);
  // Looking up or down still steps along the floor; looking sideways finds nothing on a straight line.
  assert.equal(stepFrom(walk, here, [0, -0.9, 0.3], gap * 3), fwd);
  assert.equal(stepFrom(walk, here, [1, 0, 0], gap * 3), null);
  assert.equal(walkStops(walkPoses([[0, 0, 0]])), null);
});

test("the room's up: level views give the floor's normal even when the phone was held sideways", () => {
  // Phones looking level all around the room (forward in the x–z plane, true up is -y), but half the frames were
  // shot with the phone on its side (its own "down" pointing along x).
  const poses: CameraPose[] = Array.from({ length: 40 }, (_, i) => {
    const a = (i / 40) * Math.PI * 2;
    const forward: [number, number, number] = [Math.cos(a), 0, Math.sin(a)];
    const sideways = i % 2 === 1;
    const down: [number, number, number] = sideways ? [-Math.sin(a), 0, Math.cos(a)] : [0, 1, 0];
    return { name: `${i}.jpg`, center: [0, 0, 0], forward, down };
  });
  const up = roomUpOf(poses);
  assert.ok(up[1] < -0.999, `up = ${up.map((v) => v.toFixed(3))}`);
});

test("weak spots: a stop facing sharp detail scores high, one facing a void is left out, the start always stays", () => {
  // A wall of small solid splats at z = 5 (x and y from -1 to 1). Stops at the origin: 0 faces it, 1 faces away, 2 sideways.
  const n = 400, buf = Buffer.alloc(n * 32);
  for (let i = 0; i < n; i++) {
    const o = i * 32;
    buf.writeFloatLE(((i % 20) / 10) - 1, o); buf.writeFloatLE((Math.floor(i / 20) / 10) - 1, o + 4); buf.writeFloatLE(5, o + 8);
    for (const k of [12, 16, 20]) buf.writeFloatLE(0.02, o + k);
    buf[o + 27] = 255;
  }
  const stop = (f: [number, number, number]) => ({ p: [0, 0, 0] as [number, number, number], f, m: [0.5, 0.5] as [number, number] });
  const stops = [stop([0, 0, 1]), stop([0, 0, -1]), stop([1, 0, 0]), stop([0, 0, 1])];
  const scores = spotScores(buf, stops, 1);
  assert.equal(Math.round(scores[0]), n);
  assert.equal(scores[1], 0);
  assert.equal(scores[2], 0);
  const walk = { up: [0, -1, 0] as [number, number, number], ax: [1, 0, 0] as [number, number, number], ay: [0, 0, -1] as [number, number, number], stops, start: 1 };
  const kept = withoutWeakSpots(walk, scores);
  // The sideways void goes; the backwards void is the start, so it stays (and the start index follows it).
  assert.deepEqual(kept.stops.map((st) => st.f), [[0, 0, 1], [0, 0, -1], [0, 0, 1]]);
  assert.equal(kept.stops[kept.start].f[2], -1);
  assert.equal(withoutWeakSpots(walk, [0, 0, 0, 0]).stops.length, 4); // nothing to judge by: unchanged
  const kept2 = withoutWeakSpots(walk, [400, 0, 10, 380]);
  assert.deepEqual(kept2.stops.map((s) => s.f[2]), [1, -1, 1]); // the sideways void (10 < 35% of 380) goes; the start (1) stays
  assert.equal(kept2.start, 1);
});

test("the room opens on its clearest spot, facing the way that frame looked, level", () => {
  const stop = (z: number, f: [number, number, number]) => ({ p: [0, 0, z] as [number, number, number], f, m: [0.5, 0.5] as [number, number] });
  const walk = { up: [0, -1, 0] as [number, number, number], ax: [1, 0, 0] as [number, number, number], ay: [0, 0, -1] as [number, number, number], stops: [stop(0, [0, 0, 1]), stop(1, [1, 0, 0]), stop(2, [0, 0.2, 1])], start: 0 };
  const r = startOnBestSpot(walk, [10, 500, 40])!;
  assert.deepEqual(r.walk.stops[0].p, [0, 0, 1]); // the best stop is now first
  assert.equal(r.walk.start, 0);
  assert.equal(r.walk.stops.length, 3);
  assert.deepEqual(r.view.position, [0, 0, 1]);
  assert.deepEqual(r.view.lookAt, [1, 0, 1]);
  assert.deepEqual(r.view.up, [0, -1, 0]);
  assert.equal(startOnBestSpot(walk, [1, 2]), null); // scores that don't match the stops: no change
});

test("the room never opens on a dark corner, however many tiny splats it holds", () => {
  // In front (+z): 300 tiny near-black splats. To the right (+x): 40 bright ones. Behind: nothing.
  const dark = 300, bright = 40, buf = Buffer.alloc((dark + bright) * 32);
  for (let i = 0; i < dark + bright; i++) {
    const o = i * 32, isDark = i < dark;
    const a = (i % 10) / 10 - 0.5, b = Math.floor(i / 10) / 40 - 0.5;
    if (isDark) { buf.writeFloatLE(a, o); buf.writeFloatLE(b, o + 4); buf.writeFloatLE(4, o + 8); }
    else { buf.writeFloatLE(4, o); buf.writeFloatLE(a, o + 4); buf.writeFloatLE(b, o + 8); }
    for (const k of [12, 16, 20]) buf.writeFloatLE(0.02, o + k);
    const c = isDark ? 20 : 230;
    buf[o + 24] = c; buf[o + 25] = c; buf[o + 26] = c; buf[o + 27] = 255;
  }
  const stop = (f: [number, number, number]) => ({ p: [0, 0, 0] as [number, number, number], f, m: [0.5, 0.5] as [number, number] });
  const stops = [stop([0, 0, 1]), stop([1, 0, 0]), stop([0, 0, -1])];
  const scores = spotScores(buf, stops, 1);
  const light = spotLight(buf, stops, 1);
  assert.ok(scores[0] > scores[1] * 5, "the dark corner has far more tiny splats");
  assert.ok(light[0] < 0.1 && light[1] > 0.85 && light[2] === 0, `brightness ${light.map((l) => l.toFixed(2))}`);
  const walk = { up: [0, -1, 0] as [number, number, number], ax: [1, 0, 0] as [number, number, number], ay: [0, 0, -1] as [number, number, number], stops, start: 0 };
  assert.deepEqual(startOnBestSpot(walk, scores)!.walk.stops[0].f, [0, 0, 1], "by detail alone it would open on the dark corner");
  assert.deepEqual(startOnBestSpot(walk, scores, light)!.walk.stops[0].f, [1, 0, 0], "with brightness it opens on the lit wall");
  // A room that's dark all over still opens on its most detailed spot.
  assert.deepEqual(startOnBestSpot(walk, scores, [0.1, 0.09, 0])!.walk.stops[0].f, [0, 0, 1]);
});

test("uniqueVideos: the same video uploaded as both passes is used once (2026-11-29)", async () => {
  const { uniqueVideos } = await import("../src/lib/threeD/core.ts");
  const fsm = await import("node:fs"), pathm = await import("node:path"), osm = await import("node:os");
  const dir = fsm.mkdtempSync(pathm.join(osm.tmpdir(), "uv-"));
  const a = pathm.join(dir, "a.mp4"), b = pathm.join(dir, "b.mp4"), c = pathm.join(dir, "c.mp4");
  fsm.writeFileSync(a, "same bytes"); fsm.writeFileSync(b, "same bytes"); fsm.writeFileSync(c, "other bytes");
  assert.deepEqual(uniqueVideos([a, b]), [a]);
  assert.deepEqual(uniqueVideos([a, c]), [a, c]);
  fsm.rmSync(dir, { recursive: true, force: true });
});
