// A photo "fingerprint" (difference hash) for spotting the same photo used on two listings.
// The photo is shrunk to 9x8 greys; each bit says whether a pixel is brighter than its right-hand neighbour.
// Resizing, re-compressing or small colour changes keep almost the same bits. Pure, so tests can run it.

export const DHASH_W = 9;
export const DHASH_H = 8;
export const SAME_PHOTO_BITS = 6; // at most 6 of 64 bits different = the same photo

// pixels: DHASH_W * DHASH_H grey values (0–255), row by row. Returns 16 hex characters.
export function dhashFromGray(pixels: ArrayLike<number>): string {
  if (pixels.length !== DHASH_W * DHASH_H) throw new Error("dhash needs 9x8 grey pixels");
  let hex = "";
  let nibble = 0;
  let bits = 0;
  for (let y = 0; y < DHASH_H; y++) {
    for (let x = 0; x < DHASH_W - 1; x++) {
      const left = pixels[y * DHASH_W + x];
      const right = pixels[y * DHASH_W + x + 1];
      nibble = (nibble << 1) | (left > right ? 1 : 0);
      if (++bits === 4) {
        hex += nibble.toString(16);
        nibble = 0;
        bits = 0;
      }
    }
  }
  return hex;
}

// How many bits differ between two fingerprints.
export function hamming(a: string, b: string): number {
  if (a.length !== b.length) return 64;
  let d = 0;
  for (let i = 0; i < a.length; i++) {
    let x = parseInt(a[i], 16) ^ parseInt(b[i], 16);
    while (x) {
      d += x & 1;
      x >>= 1;
    }
  }
  return d;
}

// A flat or nearly flat photo (a wall, darkness) gives almost all-zero bits and would "match" anything.
export function tooPlain(hash: string): boolean {
  const ones = [...hash].reduce((n, c) => n + [0, 1, 1, 2, 1, 2, 2, 3, 1, 2, 2, 3, 2, 3, 3, 4][parseInt(c, 16)], 0);
  return ones < 8 || ones > 56;
}
