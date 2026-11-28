// On-device photo checks, run on a small grey-scale copy of each frame before it is kept.
// Pure (no imports) so tests can run it directly.

export const ANALYSIS_W = 160;
export const ANALYSIS_H = 120;

export const LIMITS = {
  dark: 55, // average brightness (0–255) below this is too dark
  bright: 235, // above this is washed out
  blurry: 22, // sharpness (variance of the Laplacian) below this is blurry
};

export type Quality = {
  brightness: number;
  sharpness: number;
  issues: ("dark" | "bright" | "blurry")[];
  score: number; // 0 (bad) to 1 (good)
};

// Converts RGBA pixels (from a canvas) to grey levels.
export function toGray(rgba: ArrayLike<number>, w: number, h: number): Float32Array {
  const gray = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    gray[i] = 0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2];
  }
  return gray;
}

// Average brightness and sharpness of a grey image.
export function analyzeGray(gray: ArrayLike<number>, w: number, h: number): Quality {
  let sum = 0;
  for (let i = 0; i < w * h; i++) sum += gray[i];
  const brightness = sum / (w * h);

  // Variance of the Laplacian: sharp edges give big values, blur gives small ones.
  let n = 0, mean = 0, m2 = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const lap = gray[i - 1] + gray[i + 1] + gray[i - w] + gray[i + w] - 4 * gray[i];
      n++;
      const d = lap - mean;
      mean += d / n;
      m2 += d * (lap - mean);
    }
  }
  const sharpness = n > 1 ? m2 / (n - 1) : 0;

  const issues: Quality["issues"] = [];
  if (brightness < LIMITS.dark) issues.push("dark");
  if (brightness > LIMITS.bright) issues.push("bright");
  if (sharpness < LIMITS.blurry) issues.push("blurry");

  const light = brightness < LIMITS.dark ? brightness / LIMITS.dark : brightness > LIMITS.bright ? (255 - brightness) / (255 - LIMITS.bright) : 1;
  const sharp = Math.min(1, sharpness / (LIMITS.blurry * 3));
  const score = Math.round(Math.max(0, Math.min(1, light * 0.5 + sharp * 0.5)) * 100) / 100;
  return { brightness: Math.round(brightness), sharpness: Math.round(sharpness), issues, score };
}

// Plain-English advice for the owner.
export const ISSUE_TIPS: Record<Quality["issues"][number] | "too_fast" | "not_steady" | "tilt", string> = {
  dark: "Too dark. Switch on the lights or open the curtains",
  bright: "Too bright. Turn away from the window a little",
  blurry: "Blurry. Hold the phone still",
  too_fast: "Turning too fast. Slow down",
  not_steady: "Hold still for a moment",
  tilt: "Hold the phone upright",
};
