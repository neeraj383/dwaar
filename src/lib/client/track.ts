// Browser-side counting for listing insights. A random browser id (no personal data) lets the server
// count each viewer once a day. Errors are ignored: insights must never get in a renter's way.

function browserId(): string {
  try {
    let id = localStorage.getItem("vid");
    if (!id || !/^[a-z0-9-]{16,40}$/i.test(id)) {
      id = crypto.randomUUID();
      localStorage.setItem("vid", id);
    }
    return id;
  } catch {
    return crypto.randomUUID(); // private mode: counted per visit
  }
}

export function track(listingId: number, kind: "view" | "tour_open" | "tour_time", seconds?: number) {
  const body = JSON.stringify({ listingId, kind, seconds, vid: browserId() });
  try {
    // sendBeacon survives the tab closing (for time spent in the tour).
    if (kind === "tour_time" && navigator.sendBeacon) {
      navigator.sendBeacon("/api/events", new Blob([body], { type: "application/json" }));
      return;
    }
    fetch("/api/events", { method: "POST", headers: { "content-type": "application/json" }, body, keepalive: true }).catch(() => {});
  } catch {
    /* ignore */
  }
}
