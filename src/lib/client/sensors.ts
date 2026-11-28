// Phone sensors used during capture: which way the phone points (for the spin ring),
// its tilt, where it is (capture proof), and keeping the screen awake.

export type Orientation = { heading: number; tilt: number | null };

type IOSOrientationEvent = typeof DeviceOrientationEvent & { requestPermission?: () => Promise<"granted" | "denied"> };

// iPhones ask permission for motion sensors; this must run inside a tap.
export async function askMotionPermission(): Promise<boolean> {
  const E = (typeof DeviceOrientationEvent !== "undefined" ? DeviceOrientationEvent : undefined) as IOSOrientationEvent | undefined;
  if (!E) return false;
  if (typeof E.requestPermission === "function") {
    try {
      return (await E.requestPermission()) === "granted";
    } catch {
      return false;
    }
  }
  return true;
}

// Listens to the phone turning. Heading only needs to be relative: we measure how far you turned.
// Returns a stop function. If no events arrive, the caller falls back to tap-to-shoot.
export function watchOrientation(onChange: (o: Orientation) => void): () => void {
  const handler = (e: DeviceOrientationEvent) => {
    const ios = (e as DeviceOrientationEvent & { webkitCompassHeading?: number }).webkitCompassHeading;
    const heading = typeof ios === "number" ? ios : e.alpha !== null ? (360 - e.alpha) % 360 : null;
    if (heading === null) return;
    onChange({ heading, tilt: e.beta });
  };
  window.addEventListener("deviceorientation", handler);
  return () => window.removeEventListener("deviceorientation", handler);
}

export type Fix = { lat: number; lng: number; accuracy: number; at: number };

// Keeps a fresh GPS fix while capturing. onError gets a friendly message.
export function watchLocation(onFix: (f: Fix) => void, onError: (msg: string) => void): () => void {
  if (!navigator.geolocation) {
    onError("This phone can't share its location, so the tour won't get the Verified badge.");
    return () => {};
  }
  const id = navigator.geolocation.watchPosition(
    (p) => onFix({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: Math.round(p.coords.accuracy), at: Date.now() }),
    (err) =>
      onError(
        err.code === err.PERMISSION_DENIED
          ? "Location is off for this site. Allow it so your tour gets the Verified badge."
          : "We couldn't get your location yet. Stay near a window for a moment.",
      ),
    { enableHighAccuracy: true, maximumAge: 30_000, timeout: 20_000 },
  );
  return () => navigator.geolocation.clearWatch(id);
}

// Short description of the device for the capture proof, e.g. "Android 14 · Chrome 131 · 412×915".
export function deviceSummary(): string {
  const ua = navigator.userAgent;
  const os = /Android [\d.]+/.exec(ua)?.[0] ?? (/iPhone OS [\d_]+/.exec(ua)?.[0]?.replace(/_/g, ".")) ?? (/Windows|Mac OS X|Linux/.exec(ua)?.[0] ?? "Unknown OS");
  const browser = /(Chrome|CriOS|Firefox|Version)\/[\d]+/.exec(ua)?.[0]?.replace("Version", "Safari").replace("CriOS", "Chrome") ?? "Browser";
  return `${os} · ${browser} · ${screen.width}×${screen.height}`;
}

// Stops the screen going dark mid-capture (where the browser supports it).
export async function keepAwake(): Promise<() => void> {
  try {
    const nav = navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } };
    const lock = await nav.wakeLock?.request("screen");
    return () => void lock?.release().catch(() => {});
  } catch {
    return () => {};
  }
}

// Reads a prompt out loud in Indian English, if the owner turned voice on.
export function speak(text: string) {
  if (typeof speechSynthesis === "undefined") return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text.replace(/\.$/, ""));
  u.lang = "en-IN";
  u.rate = 0.95;
  speechSynthesis.speak(u);
}

// Samples for live coaching (lib/capture/coach.ts): which way the phone points and how it's tilted
// (deviceorientation), plus how much it's moving (devicemotion, gravity removed). Returns a stop function.
export function watchCoachSensors(onSample: (s: { t: number; heading: number | null; beta: number | null; gamma: number | null; shake: number | null }) => void): () => void {
  let last = { heading: null as number | null, beta: null as number | null, gamma: null as number | null, shake: null as number | null };
  const emit = () => onSample({ t: performance.now(), ...last });
  const onOrient = (e: DeviceOrientationEvent) => {
    const ios = (e as DeviceOrientationEvent & { webkitCompassHeading?: number }).webkitCompassHeading;
    last = { ...last, heading: typeof ios === "number" ? ios : e.alpha !== null ? (360 - e.alpha) % 360 : null, beta: e.beta, gamma: e.gamma };
    emit();
  };
  const onMotion = (e: DeviceMotionEvent) => {
    const a = e.acceleration;
    if (a && a.x !== null && a.y !== null && a.z !== null) {
      last = { ...last, shake: Math.hypot(a.x, a.y, a.z) };
    } else if (e.accelerationIncludingGravity?.x != null) {
      const g = e.accelerationIncludingGravity;
      last = { ...last, shake: Math.abs(Math.hypot(g.x ?? 0, g.y ?? 0, g.z ?? 0) - 9.81) };
    }
  };
  window.addEventListener("deviceorientation", onOrient);
  window.addEventListener("devicemotion", onMotion);
  return () => {
    window.removeEventListener("deviceorientation", onOrient);
    window.removeEventListener("devicemotion", onMotion);
  };
}
