import "server-only";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

// Public copies of tour images: resized, turned the right way up, and with all hidden metadata
// (EXIF, GPS, device) removed. Raw uploads are never shown to renters.

export function tourRoot(): string {
  return path.resolve(process.cwd(), process.env.TOUR_DIR || "data/tours");
}

export type Variant = { key: string; width: number; height: number };

// Makes a big (1600 px) and a small low-data (640 px) JPEG from one photo.
export async function makeVariants(src: string, keyBase: string): Promise<{ lg: Variant; sm: Variant }> {
  const input = fs.readFileSync(src);
  const out = async (edge: number, quality: number, suffix: string): Promise<Variant> => {
    const key = `${keyBase}-${suffix}.jpg`;
    const dest = path.join(tourRoot(), key);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    // sharp drops all metadata unless asked to keep it; rotate() applies the camera's orientation first.
    const info = await sharp(input, { failOn: "error" })
      .rotate()
      .resize({ width: edge, height: edge, fit: "inside", withoutEnlargement: true })
      .jpeg({ quality, mozjpeg: true })
      .toFile(dest);
    return { key, width: info.width, height: info.height };
  };
  return { lg: await out(1600, 80, "lg"), sm: await out(640, 68, "sm") };
}

// Videos are copied as they are (no ffmpeg on the server yet).
export function copyVideo(src: string, keyBase: string, ext: string): Variant {
  const key = `${keyBase}.${ext}`;
  const dest = path.join(tourRoot(), key);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
  return { key, width: 0, height: 0 };
}
