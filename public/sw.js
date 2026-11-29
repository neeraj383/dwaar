// Moovin service worker: makes the app installable and gives it a friendly offline screen.
// Kept deliberately cautious, because this app shows private data:
//   - Pages: always from the network (never stored). With no network, the offline page is shown.
//   - Built files (/_next/static) and published tour files: kept on the phone ONLY when the server says they
//     never change ("immutable" in Cache-Control). Private tour files are "no-store" and never kept.
//   - API calls, uploads and everything else: never touched (straight to the network).
// Owners' unsent shots are already safe in IndexedDB (lib/client/uploadQueue.ts); this file doesn't handle them.

const VERSION = "moovin-v4"; // v2 (Part 24): push notifications; v3 (Part 34): the Moovin name and icons; v4: the new logo
const SHELL = `${VERSION}-shell`;
const FILES = `${VERSION}-files`;
const OFFLINE_URL = "/offline";
const SHELL_URLS = [OFFLINE_URL, "/icons/icon-192.png", "/icon.svg"];
const MAX_FILES = 300; // stored built files and tour images, oldest dropped first

// The offline page needs its own styles and scripts with no network, so keep the built files it uses
// (only the never-changing ones, which is every built file in production).
// The page's data repeats the links with escaped quotes (\"), so stop at a backslash too.
// Each file gets 8 s; this is a nice-to-have, so it never holds up installing.
async function keepOfflineFiles() {
  const shell = await caches.open(SHELL);
  const page = await shell.match(OFFLINE_URL);
  if (!page) return;
  const html = await page.text();
  const urls = [...new Set(html.match(/\/_next\/static\/[^"'\\\s)>]+/g) || [])];
  await Promise.all(urls.map((u) => {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 8000);
    return immutableFirst(new Request(u, { signal: ctl.signal })).catch(() => null).finally(() => clearTimeout(t));
  }));
}

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(SHELL).then((c) => c.addAll(SHELL_URLS)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
      .then(() => keepOfflineFiles())
      .catch(() => {}),
  );
});

async function trim(cache) {
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - MAX_FILES; i++) await cache.delete(keys[i]);
}

// Never-changing files: from the phone if we have them, otherwise fetch and keep (only if marked immutable).
async function immutableFirst(request) {
  const cache = await caches.open(FILES);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  const cc = res.headers.get("cache-control") || "";
  if (res.ok && res.status === 200 && /immutable/.test(cc) && !/no-store|private/.test(cc)) {
    cache.put(request, res.clone()).then(() => trim(cache)).catch(() => {});
  }
  return res;
}

// Pages: the network every time; the offline page only when the network fails.
async function pageOrOffline(request) {
  try {
    return await fetch(request);
  } catch {
    const shell = await caches.open(SHELL);
    return (await shell.match(OFFLINE_URL)) || new Response("You're offline.", { status: 503, headers: { "content-type": "text/plain" } });
  }
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/api/tour-assets/")) {
    // Range requests (video scrubbing) go straight through.
    if (req.headers.has("range")) return;
    event.respondWith(immutableFirst(req));
    return;
  }
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/_next/")) return;
  if (req.mode === "navigate") event.respondWith(pageOrOffline(req));
});

// Push (Part 24). Pushes carry no text: wake up, ask our server for the person's newest update, and show it.
// Browsers require a visible notification for every push, so a short general one is shown if the ask fails.
self.addEventListener("push", (event) => {
  event.waitUntil((async () => {
    let update = null;
    try {
      const res = await fetch("/api/push/latest", { credentials: "same-origin", cache: "no-store" });
      if (res.ok) update = (await res.json()).update;
    } catch { /* offline: show the general note */ }
    const title = update?.title || "New update on Moovin";
    await self.registration.showNotification(title, {
      body: update?.body || "Open Moovin to see it.",
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      tag: "dwaar-update",
      renotify: true,
      data: { url: update?.url || "/inbox?tab=updates" },
    });
  })());
});

// Tapping the notification opens (or focuses) the page it's about. Only our own paths are followed.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const path = String(event.notification.data?.url || "/inbox?tab=updates");
  const url = new URL(path.startsWith("/") && !path.startsWith("//") ? path : "/inbox?tab=updates", self.location.origin).href;
  event.waitUntil((async () => {
    const open = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const c of open) {
      if (c.url === url && "focus" in c) return c.focus();
    }
    return self.clients.openWindow(url);
  })());
});
