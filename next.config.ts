import type { NextConfig } from "next";

const dev = process.env.NODE_ENV !== "production";

// Content Security Policy (Part 23): pages may load only our own files, plus OpenStreetMap map tiles. Next.js writes
// small inline scripts and styles into every page (so 'unsafe-inline' stays until we move to nonces); the 3D viewer
// starts its sorting workers from blob: addresses and compiles WebAssembly ('wasm-unsafe-eval'); in development
// React's refresh needs eval and the reload socket. Nothing may frame us, embed plugins or post forms elsewhere.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://tile.openstreetmap.org",
  "font-src 'self' data:",
  `connect-src 'self'${dev ? " ws: wss:" : ""}`,
  "media-src 'self' blob:",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "frame-src 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
].join("; ");

const nextConfig: NextConfig = {
  // The automatic check (npm run check) and the performance build use their own build folders,
  // so they never clash with a dev server that is already running.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // node:sqlite is built into Node. Keep it out of the bundle so the server loads it directly.
  webpack: (config, { isServer }) => {
    if (isServer) {
      config.externals = [...(config.externals || []), { "node:sqlite": "commonjs node:sqlite" }];
    }
    return config;
  },
  poweredByHeader: false,
  // The phone link (npm run phone) serves the dev server through a Cloudflare tunnel.
  allowedDevOrigins: ["*.trycloudflare.com"],
  // Lets admin pages answer with a real 403 (forbidden()) instead of a 200 page with a message.
  // Part 27: page changes run as browser view transitions through components/ViewTransitions.tsx. Not through
  // experimental.viewTransition: that ships Next's experimental React build (+12 KB on every page, over budget).
  experimental: { authInterrupts: true },
  // Safety headers on every response. Camera, motion sensors and location are allowed only on our own pages
  // (the owner capture screen needs them); pages can't be framed by other sites.
  async headers() {
    return [{
      // The service worker must always be checked for updates, and may control the whole site.
      source: "/sw.js",
      headers: [
        { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
        { key: "Service-Worker-Allowed", value: "/" },
      ],
    }, {
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "X-Frame-Options", value: "SAMEORIGIN" },
        { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=(self), accelerometer=(self), gyroscope=(self), magnetometer=(self), payment=()" },
        { key: "Content-Security-Policy", value: csp },
        { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
        // Browsers only honour this over https (Caddy also sends it on the server). Not in development: a dev https
        // tunnel address must not be pinned.
        ...(dev ? [] : [{ key: "Strict-Transport-Security", value: "max-age=15552000" }]),
      ],
    }];
  },
};

export default nextConfig;
