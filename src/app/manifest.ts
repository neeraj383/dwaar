import type { MetadataRoute } from "next";
import { appName } from "@/components/Logo";

// The installable app ("Add to home screen"): opens full screen like a normal app, with its own icon and
// shortcuts. Icons are made from src/app/icon.svg by scripts/make-icons.mjs. The service worker is public/sw.js.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: `${appName()} · Verified home tours`,
    short_name: appName(),
    description: "See the home before you visit. Verified tours of rental homes in Bengaluru, and a 10-minute tour shoot for owners.",
    lang: "en-IN",
    dir: "ltr",
    start_url: "/?source=app",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#fdf8ef",
    theme_color: "#2b2f7a",
    categories: ["lifestyle", "business"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
    ],
    shortcuts: [
      { name: "Search homes", short_name: "Search", url: "/rent?source=app", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "My shortlist", short_name: "Shortlist", url: "/shortlist?source=app", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "My homes (owners)", short_name: "My homes", url: "/owner?source=app", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "How to shoot a tour", short_name: "Shoot", url: "/how-to-shoot?source=app", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
