// Only allow redirects to our own pages, never to another website ("//evil.com" or "https://...").
export function safeNext(next: string | undefined | null, fallback = "/"): string {
  if (!next || typeof next !== "string") return fallback;
  if (!next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  return next;
}
