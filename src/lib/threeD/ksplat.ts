import "server-only";
import fs from "node:fs";

// The viewer's own packed format (.ksplat, compression level 2), made next to each room's .splat (2026-11-24).
// Measured on the lab hall: 6.3 MB → 4.75 MB (25% smaller) with the same look, and it loads faster. The .splat stays
// as the master copy: the GPU worker sends it, and the walking stops are scored from it.
// Made in the background (about 0.4 s a room) and never blocks anything; until it exists, the .splat is served.

const making = new Set<string>();

export function ksplatPath(splatFile: string): string {
  return splatFile.replace(/\.splat$/, ".ksplat");
}

export function ensureKsplat(splatFile: string): void {
  const out = ksplatPath(splatFile);
  if (making.has(out) || fs.existsSync(out) || !fs.existsSync(splatFile)) return;
  making.add(out);
  void (async () => {
    try {
      // Loaded only here (the viewer's library also runs in Node): it never reaches a page's first download.
      const G = await import("@mkkellogg/gaussian-splats-3d");
      const b = fs.readFileSync(splatFile);
      const arr = G.SplatParser.parseStandardSplatToUncompressedSplatArray(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
      const packed = G.SplatBufferGenerator.getStandardGenerator(1, 2).generateFromUncompressedSplatArray(arr);
      // Written under a temporary name first, so a half-written file is never served.
      fs.writeFileSync(`${out}.part`, Buffer.from(packed.bufferData));
      fs.renameSync(`${out}.part`, out);
    } catch (err) {
      console.warn(`[3d] couldn't make ${out}: ${(err as Error).message}`);
    } finally {
      making.delete(out);
    }
  })();
}
