// Camera helpers for the capture screen: open the back camera, grab a frame as a JPEG, and check its quality.
// A dev-only simulator draws a fake room so the whole flow can be tested without a phone.

import { ANALYSIS_H, ANALYSIS_W, analyzeGray, toGray, type Quality } from "../capture/quality";

export type Shot = { blob: Blob; width: number; height: number; quality: Quality };

export class CameraError extends Error {}

// Opens the back camera. Throws CameraError with an owner-friendly message.
export async function openCamera(): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new CameraError("This browser can't use the camera. Open this page in Chrome or Safari on your phone.");
  }
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: false,
      // 1080p at 30 fps: enough detail for tours and for 3D later, small enough for 4G uploads.
      video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } },
    });
  } catch (err) {
    const name = (err as DOMException)?.name;
    if (name === "NotAllowedError") throw new CameraError("Camera access was blocked. Allow the camera for this site in your browser settings, then try again.");
    if (name === "NotFoundError" || name === "OverconstrainedError") throw new CameraError("We couldn't find a camera on this device.");
    throw new CameraError("The camera couldn't start. Close other apps using the camera and try again.");
  }
}

// What the camera is really giving (phones may give less than we ask for).
export function cameraSettings(stream: MediaStream | null): { width: number | null; height: number | null; frameRate: number | null } {
  const t = stream?.getVideoTracks()[0];
  const s = t?.getSettings?.() ?? {};
  return { width: s.width ?? null, height: s.height ?? null, frameRate: s.frameRate ?? null };
}

export function stopStream(stream: MediaStream | null) {
  stream?.getTracks().forEach((t) => t.stop());
}

// Quick quality check of what the camera sees right now (small and cheap, runs many times a second).
export function checkFrame(video: HTMLVideoElement, scratch: HTMLCanvasElement): Quality | null {
  if (!video.videoWidth) return null;
  scratch.width = ANALYSIS_W;
  scratch.height = ANALYSIS_H;
  const ctx = scratch.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(video, 0, 0, ANALYSIS_W, ANALYSIS_H);
  const px = ctx.getImageData(0, 0, ANALYSIS_W, ANALYSIS_H).data;
  return analyzeGray(toGray(px, ANALYSIS_W, ANALYSIS_H), ANALYSIS_W, ANALYSIS_H);
}

// Takes a full photo from the live video: longest side up to 1600 px, JPEG.
export async function grabShot(video: HTMLVideoElement, scratch: HTMLCanvasElement, maxEdge = 1600): Promise<Shot | null> {
  const quality = checkFrame(video, scratch);
  if (!quality) return null;
  const scale = Math.min(1, maxEdge / Math.max(video.videoWidth, video.videoHeight));
  const w = Math.round(video.videoWidth * scale), h = Math.round(video.videoHeight * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  canvas.getContext("2d")!.drawImage(video, 0, 0, w, h);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
  return blob ? { blob, width: w, height: h, quality } : null;
}

// Recording quality for the 3D walkthrough (Part 19): about 12 Mbps at 1080p and 6 at 720p, close to what phones use
// in their own camera app. (It was a flat 5 Mbps; the 3D builder needs every fine edge it can get.)
export function walkBitrate(stream: MediaStream | null): number {
  const s = cameraSettings(stream);
  const px = (s.width ?? 1280) * (s.height ?? 720);
  return Math.round(Math.min(16_000_000, Math.max(6_000_000, (px / (1920 * 1080)) * 12_000_000)));
}

// Holds the white balance steady for one pass, where the phone allows it (Chrome on Android does), so the colours
// don't drift between frames. Exposure and focus stay automatic: owners walk from bright windows into dark corners.
// Returns a function that lets it adjust again. Does nothing where unsupported.
type ColourCaps = { whiteBalanceMode?: string[] };
type ColourSettings = { colorTemperature?: number };
export async function holdColours(stream: MediaStream | null): Promise<() => void> {
  const t = stream?.getVideoTracks()[0];
  const caps = (t?.getCapabilities?.() ?? {}) as ColourCaps;
  const temp = (t?.getSettings?.() as ColourSettings | undefined)?.colorTemperature;
  if (!t || !caps.whiteBalanceMode?.includes("manual") || typeof temp !== "number") return () => {};
  try {
    await t.applyConstraints({ advanced: [{ whiteBalanceMode: "manual", colorTemperature: temp } as MediaTrackConstraintSet] });
  } catch {
    return () => {};
  }
  return () => { void t.applyConstraints({ advanced: [{ whiteBalanceMode: "continuous" } as MediaTrackConstraintSet] }).catch(() => {}); };
}

// The best video format this browser can record.
export function recorderMime(): string | null {
  if (typeof MediaRecorder === "undefined") return null;
  for (const m of ["video/mp4;codecs=avc1", "video/mp4", "video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"]) {
    if (MediaRecorder.isTypeSupported(m)) return m;
  }
  return null;
}

// ---------- Dev-only simulator ----------

export type SimControls = { heading: number; dim: boolean };

// A drawn "room" that turns with the simulated heading, streamed like a camera.
export function simulatorStream(controls: SimControls): { stream: MediaStream; stop: () => void } {
  const canvas = document.createElement("canvas");
  canvas.width = 960;
  canvas.height = 720;
  const ctx = canvas.getContext("2d")!;
  const walls = ["#e9d8c4", "#d7e3ea", "#e8e0f0", "#dfe8d6"];
  // A timer, not requestAnimationFrame, so the fake camera keeps updating in a background tab.
  let timer: ReturnType<typeof setTimeout> | undefined;
  const draw = () => {
    const h = ((controls.heading % 360) + 360) % 360;
    // 90° of the room fills the screen width.
    const pxPerDeg = canvas.width / 90;
    for (let x = 0; x < canvas.width; x += 4) {
      const deg = (h - 45 + x / pxPerDeg + 360) % 360;
      ctx.fillStyle = walls[Math.floor(deg / 90)];
      ctx.fillRect(x, 0, 4, canvas.height);
    }
    // Windows, doors and furniture fixed to the room, so they slide past as you turn.
    const things: [number, number, number, number, string][] = [
      [20, 160, 22, 200, "#9fc3dd"], [110, 120, 18, 420, "#8a5a3c"], [190, 380, 40, 160, "#6b7a8f"],
      [250, 150, 26, 220, "#9fc3dd"], [320, 420, 30, 120, "#a3684a"],
    ];
    for (const [deg, y, width, height, color] of things) {
      const d = ((deg - (h - 45) + 540) % 360) - 180;
      const x = (d + 0) * pxPerDeg;
      ctx.fillStyle = color;
      ctx.fillRect(x, y, width * pxPerDeg * 0.5, height);
      ctx.strokeStyle = "#2b2b2b";
      ctx.lineWidth = 3;
      ctx.strokeRect(x, y, width * pxPerDeg * 0.5, height);
    }
    ctx.fillStyle = "#c9b79c";
    ctx.fillRect(0, canvas.height - 90, canvas.width, 90);
    // Fine texture so the sharpness check has edges to find.
    for (let i = 0; i < 900; i++) {
      ctx.fillStyle = i % 2 ? "rgba(0,0,0,0.25)" : "rgba(255,255,255,0.35)";
      ctx.fillRect((i * 97 + h * pxPerDeg * 7) % canvas.width, (i * 53) % canvas.height, 3, 3);
    }
    ctx.fillStyle = "#1c2230";
    ctx.font = "bold 28px sans-serif";
    ctx.fillText(`SIMULATOR · heading ${Math.round(h)}°`, 24, 48);
    if (controls.dim) {
      ctx.fillStyle = "rgba(0,0,0,0.82)";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    timer = setTimeout(draw, 50);
  };
  draw();
  const stream = canvas.captureStream(30);
  return { stream, stop: () => { clearTimeout(timer); stream.getTracks().forEach((t) => t.stop()); } };
}

// ---------- Videos picked from the gallery (Part 17) ----------

export type VideoFileInfo = { seconds: number; width: number; height: number; darkPct: number; mime: string };
const VIDEO_TYPES: Record<string, string> = { mp4: "video/mp4", m4v: "video/mp4", mov: "video/quicktime", webm: "video/webm" };

// The file's real type (some phones leave it empty), or null when it isn't a video we accept.
export function videoMime(file: File): string | null {
  const t = (file.type || "").split(";")[0].toLowerCase();
  if (["video/mp4", "video/quicktime", "video/webm"].includes(t)) return t;
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  return VIDEO_TYPES[ext] ?? null;
}

// Reads a picked video on the phone (nothing is uploaded): length, picture size, and how much of it is too dark,
// from 8 frames spread through it. Throws a friendly error when the phone can't open the video.
export async function inspectVideoFile(file: File): Promise<VideoFileInfo> {
  const mime = videoMime(file);
  if (!mime) throw new CameraError("That isn't a video we can use. Pick an MP4 or MOV video from your gallery.");
  const url = URL.createObjectURL(file);
  const v = document.createElement("video");
  v.muted = true;
  v.playsInline = true;
  v.preload = "auto";
  v.src = url;
  try {
    await new Promise<void>((resolve, reject) => {
      v.onloadedmetadata = () => resolve();
      v.onerror = () => reject(new CameraError("This phone can't open that video. Try another, or film it in the app."));
      setTimeout(() => reject(new CameraError("The video took too long to open. Try a shorter one.")), 20000);
    });
    // Videos recorded by browsers (WebM) often have no length in their header: the browser says Infinity until
    // it has been asked to look at the very end, so seek far past it and wait for the real length.
    if (!Number.isFinite(v.duration)) {
      await new Promise<void>((resolve) => {
        const done = () => { v.removeEventListener("durationchange", check); v.removeEventListener("timeupdate", check); resolve(); };
        const check = () => { if (Number.isFinite(v.duration)) done(); };
        v.addEventListener("durationchange", check);
        v.addEventListener("timeupdate", check);
        v.currentTime = 1e101;
        setTimeout(done, 8000);
      });
    }
    const seconds = Number.isFinite(v.duration) ? v.duration : 0;
    const scratch = document.createElement("canvas");
    let dark = 0, judged = 0;
    for (let i = 1; i <= 8 && seconds > 0; i++) {
      await new Promise<void>((resolve) => {
        const done = () => { v.removeEventListener("seeked", done); resolve(); };
        v.addEventListener("seeked", done);
        v.currentTime = (seconds * i) / 9;
        setTimeout(done, 3000); // some phones never fire "seeked" for odd frames
      });
      const q = checkFrame(v, scratch);
      if (q) { judged++; if (q.issues.includes("dark")) dark++; }
    }
    return { seconds, width: v.videoWidth, height: v.videoHeight, darkPct: judged ? (dark / judged) * 100 : 0, mime };
  } finally {
    v.removeAttribute("src");
    v.load();
    URL.revokeObjectURL(url);
  }
}

// ---------- Pictures from the computer or phone gallery (Part 18) ----------

export type PreparedImage = { blob: Blob; width: number; height: number; quality: Quality };
const MAX_EDGE = 2400; // big camera photos are shrunk to this (sharp enough for tours, well under the 10 MB limit)
const MIN_SHORT_SIDE = 480;

// Opens a picture on the device (nothing is uploaded yet): turned the right way up from its own orientation tag,
// shrunk to at most 2400 px and saved as a fresh JPEG (which drops location and camera details),
// then checked for dark, washed-out or blurry. Throws a friendly CameraError when it can't be used.
export async function prepareImageFile(file: File): Promise<PreparedImage> {
  if (!/^image\//.test(file.type) && !/\.(jpe?g|png|webp|heic|heif)$/i.test(file.name)) {
    throw new CameraError("That isn't a picture. Choose JPEG, PNG or WebP photos.");
  }
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new CameraError(/\.hei[cf]$/i.test(file.name)
      ? "This browser can't open HEIC photos. On iPhone, upload from Safari, or set Camera → Formats → Most Compatible."
      : "This picture couldn't be opened. Try saving it as a JPEG.");
  }
  try {
    if (Math.min(bitmap.width, bitmap.height) < MIN_SHORT_SIDE) {
      throw new CameraError(`This picture is too small (${bitmap.width}×${bitmap.height}). Use photos at least ${MIN_SHORT_SIDE} px on the short side.`);
    }
    const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
    const w = Math.round(bitmap.width * scale), h = Math.round(bitmap.height * scale);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, w, h);
    const small = document.createElement("canvas");
    small.width = ANALYSIS_W;
    small.height = ANALYSIS_H;
    const sctx = small.getContext("2d", { willReadFrequently: true })!;
    sctx.drawImage(bitmap, 0, 0, ANALYSIS_W, ANALYSIS_H);
    const quality = analyzeGray(toGray(sctx.getImageData(0, 0, ANALYSIS_W, ANALYSIS_H).data, ANALYSIS_W, ANALYSIS_H), ANALYSIS_W, ANALYSIS_H);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.88));
    if (!blob) throw new CameraError("This picture couldn't be prepared. Try another one.");
    return { blob, width: w, height: h, quality };
  } finally {
    bitmap.close();
  }
}

// "Computer upload" on a desk or laptop, "Gallery upload" on a phone or tablet (for the capture proof).
export function uploadSourceLabel(): string {
  return typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches ? "Gallery upload" : "Computer upload";
}
