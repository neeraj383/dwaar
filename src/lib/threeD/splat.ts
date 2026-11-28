// Turns a trained Gaussian-splat .ply (from Brush) into the compact ".splat" format web viewers load:
// 32 bytes per splat = position (3 × float32), scale (3 × float32), colour + opacity (4 × uint8), rotation (4 × uint8).
// Nearly invisible splats are dropped, and the rest are sorted so the most visible load first.
// Pure (Buffer in, Buffer out) so it can be tested on a made-up file.

const SIZE: Record<string, number> = { float: 4, float32: 4, double: 8, uchar: 1, uint8: 1, int: 4, int32: 4, uint: 4, uint32: 4, short: 2, ushort: 2 };
const SH_C0 = 0.28209479177387814;
const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));
const clamp8 = (v: number) => Math.max(0, Math.min(255, Math.round(v)));

export type SplatResult = { data: Buffer; splatsIn: number; splatsKept: number };

export function plyToSplat(buf: Buffer, minOpacity = 0.05): SplatResult {
  const marker = buf.indexOf("end_header\n");
  if (marker < 0) throw new Error("Not a PLY file");
  const headerEnd = marker + "end_header\n".length;
  const header = buf.subarray(0, headerEnd).toString("latin1");
  if (!/format binary_little_endian/.test(header)) throw new Error("Only binary little-endian PLY files are supported");
  const count = Number(header.match(/element vertex (\d+)/)?.[1] ?? 0);
  const props = [...header.matchAll(/^property (\w+) (\w+)$/gm)].map((m) => ({ type: m[1], name: m[2] }));
  const offsets: Record<string, { at: number; type: string }> = {};
  let stride = 0;
  for (const p of props) {
    if (!SIZE[p.type]) throw new Error(`Unsupported PLY property type ${p.type}`);
    offsets[p.name] = { at: stride, type: p.type };
    stride += SIZE[p.type];
  }
  for (const need of ["x", "y", "z", "opacity", "scale_0", "rot_0", "f_dc_0"]) if (!offsets[need]) throw new Error(`The PLY has no ${need}`);
  if (headerEnd + count * stride > buf.length) throw new Error("The PLY file is cut short");

  const read = (i: number, name: string) => {
    const o = offsets[name];
    if (!o) return 0;
    const at = headerEnd + i * stride + o.at;
    switch (o.type) {
      case "double": return buf.readDoubleLE(at);
      case "uchar": case "uint8": return buf[at] / 255;
      case "int": case "int32": return buf.readInt32LE(at);
      default: return buf.readFloatLE(at);
    }
  };

  const keep: { i: number; opacity: number; score: number }[] = [];
  for (let i = 0; i < count; i++) {
    const opacity = sigmoid(read(i, "opacity"));
    if (opacity < minOpacity) continue;
    const s = Math.exp(read(i, "scale_0")) * Math.exp(read(i, "scale_1")) * Math.exp(read(i, "scale_2"));
    keep.push({ i, opacity, score: opacity * s });
  }
  keep.sort((a, b) => b.score - a.score);

  const out = Buffer.alloc(keep.length * 32);
  keep.forEach(({ i, opacity }, k) => {
    const o = k * 32;
    out.writeFloatLE(read(i, "x"), o);
    out.writeFloatLE(read(i, "y"), o + 4);
    out.writeFloatLE(read(i, "z"), o + 8);
    out.writeFloatLE(Math.exp(read(i, "scale_0")), o + 12);
    out.writeFloatLE(Math.exp(read(i, "scale_1")), o + 16);
    out.writeFloatLE(Math.exp(read(i, "scale_2")), o + 20);
    out[o + 24] = clamp8((0.5 + SH_C0 * read(i, "f_dc_0")) * 255);
    out[o + 25] = clamp8((0.5 + SH_C0 * read(i, "f_dc_1")) * 255);
    out[o + 26] = clamp8((0.5 + SH_C0 * read(i, "f_dc_2")) * 255);
    out[o + 27] = clamp8(opacity * 255);
    let r = [read(i, "rot_0"), read(i, "rot_1"), read(i, "rot_2"), read(i, "rot_3")];
    const len = Math.hypot(...r) || 1;
    r = r.map((v) => v / len);
    for (let j = 0; j < 4; j++) out[o + 28 + j] = clamp8(r[j] * 128 + 128);
  });
  return { data: out, splatsIn: count, splatsKept: keep.length };
}

// A tiny made-up splat file (a small coloured cube of points), used when THREED_MODE=fake and by the tests.
export function demoSplat(points = 512): Buffer {
  const side = Math.round(Math.cbrt(points));
  const out = Buffer.alloc(side * side * side * 32);
  let k = 0;
  for (let x = 0; x < side; x++) for (let y = 0; y < side; y++) for (let z = 0; z < side; z++) {
    const o = k++ * 32;
    out.writeFloatLE(x / side - 0.5, o); out.writeFloatLE(y / side - 0.5, o + 4); out.writeFloatLE(z / side + 1, o + 8);
    for (let j = 0; j < 3; j++) out.writeFloatLE(0.02, o + 12 + j * 4);
    out[o + 24] = clamp8((x / side) * 255); out[o + 25] = clamp8((y / side) * 255); out[o + 26] = clamp8((z / side) * 255); out[o + 27] = 230;
    out[o + 28] = 255; out[o + 29] = 128; out[o + 30] = 128; out[o + 31] = 128;
  }
  return out;
}

