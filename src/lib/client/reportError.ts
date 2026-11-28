// Sends a browser error to /api/client-errors (Part 23). At most 5 reports per page load, never throws, and the
// address is sent without its query string (it could hold a preview key or a phone number).
let sent = 0;

export function reportError(err: unknown): void {
  if (typeof window === "undefined" || sent >= 5) return;
  sent++;
  const e = err instanceof Error ? err : new Error(String(err));
  try {
    void fetch("/api/client-errors", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ message: e.message || "Unknown error", stack: e.stack, page: window.location.pathname }),
      keepalive: true,
    }).catch(() => {});
  } catch { /* reporting must never break the page */ }
}
