// Accessibility checks on the HTML of the main pages, plus colour contrast of the design tokens (WCAG AA).
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { SEED } from "./lib.mjs";

// ---- Contrast (WCAG 2.1) ----
const hex = (h) => { const x = h.replace("#", ""); return [0, 2, 4].map((i) => parseInt(x.slice(i, i + 2), 16) / 255); };
const lum = (h) => { const [r, g, b] = hex(h).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

// ---- Tiny HTML checks (no extra packages) ----
const strip = (s) => s.replace(/<svg[\s\S]*?<\/svg>/g, "").replace(/<[^>]+>/g, "").replace(/&[a-z#0-9]+;/gi, "x").trim();
const attr = (tag, name) => tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];

function htmlProblems(html) {
  const problems = [];
  const body = html.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<template[\s\S]*?<\/template>/g, "");
  if (!/<html[^>]*\slang="en-IN"/.test(html)) problems.push("no lang on <html>");
  const vp = html.match(/<meta name="viewport" content="([^"]+)"/)?.[1] ?? "";
  if (!vp || /user-scalable=no|maximum-scale=1(?!\d)/.test(vp)) problems.push(`viewport blocks zoom or is missing (${vp})`);
  const h1 = (body.match(/<h1[\s>]/g) ?? []).length;
  if (h1 !== 1) problems.push(`${h1} <h1> headings (should be 1)`);
  if (!/<a [^>]*class="skip-link"[^>]*href="#main"|<a [^>]*href="#main"[^>]*class="skip-link"/.test(body)) problems.push("no skip link to #main");
  if (!/<main[^>]*\sid="main"/.test(body)) problems.push("no <main id=\"main\">");
  for (const m of body.matchAll(/<img\b[^>]*>/g)) if (attr(m[0], "alt") === undefined) problems.push(`image without alt: ${m[0].slice(0, 80)}`);
  for (const m of body.matchAll(/<(input|select|textarea)\b[^>]*>/g)) {
    const tag = m[0];
    const type = attr(tag, "type");
    if (type === "hidden" || type === "submit") continue;
    const id = attr(tag, "id");
    const named = attr(tag, "aria-label") || attr(tag, "aria-labelledby") || attr(tag, "title");
    const before = body.slice(0, m.index);
    const inLabel = before.lastIndexOf("<label") > before.lastIndexOf("</label>");
    const forLabel = id && new RegExp(`<label[^>]*\\sfor="${id}"`).test(body);
    if (!named && !inLabel && !forLabel) problems.push(`form field without a label: ${tag.slice(0, 90)}`);
  }
  for (const m of body.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)) {
    if (!strip(m[2]) && !attr(m[0], "aria-label") && !attr(m[0], "title")) problems.push(`button without a name: ${m[0].slice(0, 90)}`);
  }
  for (const m of body.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)) {
    if (!strip(m[2]) && !attr(m[0], "aria-label") && !/<img[^>]+alt="[^"]+"/.test(m[2])) problems.push(`link without a name: ${m[0].slice(0, 90)}`);
  }
  if (/tabindex="[1-9]/.test(body)) problems.push("positive tabindex (breaks keyboard order)");
  const ids = [...body.matchAll(/\sid="([^"]+)"/g)].map((x) => x[1]);
  const dup = ids.find((x, i) => ids.indexOf(x) !== i);
  if (dup) problems.push(`duplicate id "${dup}"`);
  return problems;
}

export default async function pages(ctx) {
  const { ok, page, db } = ctx;

  // Colour tokens from the one stylesheet
  const css = fs.readFileSync(path.join(ctx.appDir, "src/app/globals.css"), "utf8");
  const token = (name) => css.match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`))?.[1];
  const pairs = [
    ["ink", "bg", "body text on the page"], ["ink", "surface", "body text on cards"],
    ["ink-2", "bg", "secondary text on the page"], ["ink-2", "surface", "secondary text on cards"], ["ink-2", "surface-2", "secondary text on tinted boxes"],
    ["ink-3", "surface", "small labels on cards"], ["ink-3", "bg", "small labels on the page"],
    ["brand", "surface", "links and outline buttons"], ["brand", "bg", "links on the page"], ["brand", "brand-tint", "selected chips"],
    ["verified", "verified-tint", "Verified badge"], ["verified", "surface", "success text"],
    ["warn-ink", "warn-tint", "warning banners"], ["danger", "danger-tint", "error chips"], ["danger", "surface", "error text"],
    // Part 12 (teal + brass)
    ["on-brand", "header", "white text on the deep teal header and hero"], ["brass-on-dark", "header", "brass text on the deep teal band"],
    ["brass-ink", "brass-tint", "brass eyebrows"], ["brass-ink", "bg", "brass text on the page"], ["brass-ink", "surface", "brass text on cards"],
    ["terracotta-ink", "terracotta-tint", "warm chips"], ["terracotta-ink", "surface", "terracotta text"], ["ink-3", "surface-2", "small labels on tinted boxes"],
    ["header", "brass-on-dark", "deep teal text on the brass Log in button"], ["on-brand", "brand-strong", "white text on pressed buttons"],
    // Part 13 (listing score grades and tips)
    ["warn-ink", "surface", "score grade D"], ["brand", "brass-tint", "score tips on brass"], ["ink-2", "brass-tint", "tip text on brass"],
    // Part 34 (Moovin teal): white on teal buttons, dark text on the marigold spark, mint on the deep teal band
    ["ink", "gold", "dark text on marigold"], ["ink", "gold-strong", "dark text on pressed marigold"], ["on-brand", "brand", "white text on teal buttons"],
    ["mint", "header", "mint highlights on the deep teal band"], ["ink-2", "surface-2", "secondary text on tinted boxes"], ["brand", "surface-2", "teal links on tinted boxes"],
  ];
  for (const [fg, bg, use] of pairs) {
    const a = token(fg), b = token(bg);
    if (!a || !b) { ok(false, `contrast: tokens --${fg} / --${bg} not found`); continue; }
    const cr = contrast(a, b);
    ok(cr >= 4.5, `contrast ${cr.toFixed(2)}:1 for ${use} (--${fg} on --${bg}), AA needs 4.5`);
  }
  ok(contrast("#ffffff", token("brand")) >= 4.5, `contrast ${contrast("#ffffff", token("brand")).toFixed(2)}:1 white text on primary buttons`);
  const badge = css.match(/\.badge \{[^}]*background: (#[0-9a-fA-F]{6})/)?.[1];
  if (badge) ok(contrast("#ffffff", badge) >= 4.5, `contrast ${contrast("#ffffff", badge).toFixed(2)}:1 white on the count badges`);
  // Part 31: dark mode. Its tokens live in public/theme-dark.css; the same pairs must pass there too.
  const dark = fs.readFileSync(path.join(ctx.appDir, "public", "theme-dark.css"), "utf8");
  const dtoken = (n) => dark.match(new RegExp(`--${n}:\\s*(#[0-9a-fA-F]{6})`))?.[1] ?? token(n);
  for (const [fg, bg, use] of [...pairs.filter(([f, b]) => !["header", "gold", "gold-strong", "brand", "brand-strong"].includes(b) && f !== "header")]) {
    const cr = contrast(dtoken(fg), dtoken(bg));
    ok(cr >= 4.5, `dark mode: contrast ${cr.toFixed(2)}:1 for ${use} (--${fg} on --${bg})`);
  }
  for (const [fg, bg, use] of [["#ffffff", dtoken("brand-fill"), "white on teal fills"], ["#ffffff", dtoken("verified-fill"), "white on green fills"], ["#10302c", token("gold"), "dark text on marigold"], ["#075e56", "#ffffff", "teal text on the white Log in button"], ["#ffffff", dtoken("header"), "white on the header"]]) {
    const cr = contrast(fg, bg);
    ok(cr >= 4.5, `dark mode: contrast ${cr.toFixed(2)}:1 for ${use}`);
  }
  // Part 34: the deep teal header band (white text, mint tagline, the white Log in button with teal text).
  for (const [fg, bg, use] of [["#ffffff", token("header"), "white on the header"], [token("mint"), token("header"), "the mint tagline on the header"], [token("brand-strong"), "#ffffff", "teal text on the white Log in button"]]) {
    const cr = contrast(fg, bg);
    ok(cr >= 4.5, `teal header: contrast ${cr.toFixed(2)}:1 for ${use}`);
  }
  ok(css.includes(".site-header { position: sticky; top: 0; z-index: 20; background: var(--header);") && token("header") === "#075e56", "the header is the deep teal band");
  ok(/:focus-visible/.test(css), "keyboard focus is styled (:focus-visible)");
  ok(/@media \(prefers-reduced-motion: reduce\)/.test(css), "animations respect 'reduce motion'");

  // Pages, as the people who use them
  const renter = (await ctx.login(ctx.phone(), { name: "Asha Check" })).cookie;
  const owner = (await ctx.login(SEED.owners[1])).cookie;
  const admin = (await ctx.login(SEED.admin)).cookie;
  const live = db.prepare("SELECT id FROM listings WHERE status = 'live' AND under_review = 0 ORDER BY id LIMIT 3").all().map((x) => x.id);
  const conv = db.prepare("SELECT id FROM conversations WHERE owner_id = 2 LIMIT 1").get()?.id;
  const list = [
    ["", "/"], ["", "/rent"], ["", "/rent?q=hsr&view=map"], ["", `/listing/2`], ["", `/compare?ids=${live.join(",")}`], ["", "/login"],
    ["", "/privacy"], ["", "/terms"], ["", "/design"], ["", "/how-to-shoot"], ["", "/how-to-shoot/practice"], ["", "/3d"],
    [renter, "/shortlist"], [renter, "/inbox"], [renter, "/inbox?tab=updates"], [renter, "/visits"], [renter, "/account"], [renter, "/me"], [renter, "/welcome"], [renter, "/plan"], [renter, "/about-you"], [renter, "/searches"], [renter, "/trips"],
    [owner, "/owner"], [owner, "/owner/new"], ["", "/owner/login"], [owner, "/owner/listings/2"], [owner, "/owner/listings/2/visit-times"], [owner, "/owner/listings/2/edit"],
    [owner, "/owner/listings/2/tour"], [owner, "/owner/leads"], ...(conv ? [[owner, `/inbox/${conv}`]] : []),
    [admin, "/admin"], [admin, "/admin/listings"], [admin, "/admin/listings?tab=all"], [admin, "/admin/listings/2"], [admin, "/admin/reports"], [admin, "/admin/users"], [admin, "/admin/audit"], [admin, "/admin/import"], [admin, "/admin/system"],
  ];
  for (const [cookie, p] of list) {
    const r = await page(cookie, p);
    if (r.status !== 200) { ok(false, `${p}: page loads (got ${r.status})`); continue; }
    const problems = htmlProblems(r.html);
    ok(problems.length === 0, `${p}: accessible HTML${problems.length ? ` — ${problems.slice(0, 4).join("; ")}${problems.length > 4 ? ` (+${problems.length - 4} more)` : ""}` : ""}`);
  }
  const nf = await page("", "/no-such-page");
  ok(nf.status === 404 && /We couldn't find that page|We couldn&#x27;t find that page/.test(nf.html) && htmlProblems(nf.html).length === 0, "an unknown address gives a friendly, accessible 404 page");
  // Known gap (Next 15.5): notFound() inside a page answers 404 + noindex, but the message is drawn by the browser.
  const gone = await page("", "/listing/999999");
  ok(gone.status === 404 && /<meta name="robots" content="noindex"/.test(gone.html), "a missing home answers 404 and isn't indexed");

  // SEO and app basics
  let r = await ctx.call("", "GET", "/robots.txt");
  ok(r.status === 200 && /Disallow: \/admin/.test(r.text) && /Sitemap:/.test(r.text), "robots.txt keeps private areas out of search engines and points to the sitemap");
  r = await ctx.call("", "GET", "/sitemap.xml");
  ok(r.status === 200 && r.text.includes(`/listing/${live[0]}`) && !r.text.includes("/admin"), "sitemap.xml lists live homes");
  ok(r.text.includes("/how-to-shoot"), "sitemap.xml lists the shooting guide");

  // Shooting guide (Part 10): public, works from a WhatsApp link with a proper preview
  const guide = await page("", "/how-to-shoot");
  ok(guide.status === 200 && /<meta property="og:title" content="How to shoot a home tour/.test(guide.html), "the shooting guide opens logged out with a WhatsApp preview title");
  ok((guide.html.match(/class="guide-card"/g) ?? []).length === 4 && /href="\/how-to-shoot\/practice"/.test(guide.html), "the guide shows 4 tip cards and links to the practice run");
  ok(/href="https:\/\/wa\.me\/\?text=[^"]*how-to-shoot/.test(guide.html), "the guide can be sent on WhatsApp");
  r = await ctx.call("", "GET", "/robots.txt");
  ok(/Allow: \/how-to-shoot/.test(r.text), "robots.txt lets search engines read the shooting guide");

  // Phone link (npm run phone): visits from outside this PC need the preview key; this PC is unaffected.
  const raw = (p, headers = {}) => new Promise((resolve, reject) => {
    const u = new URL(ctx.base + p);
    http.get({ hostname: u.hostname, port: u.port, path: u.pathname + u.search, headers }, (res) => {
      let body = "";
      res.on("data", (c) => (body += c));
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body }));
    }).on("error", reject);
  });
  const tunnel = { "cf-ray": "8f00check-BLR", "cf-connecting-ip": "203.0.113.9" };
  let g = await raw("/", tunnel);
  ok(g.status === 401 && /Private preview/.test(g.body), "a visit through the tunnel without the key gets 'Private preview'");
  g = await raw("/api/search", tunnel);
  ok(g.status === 401 && /preview key/.test(g.body), "the API through the tunnel without the key answers 401 JSON");
  g = await raw("/?key=wrong", tunnel);
  ok(g.status === 401, "a wrong preview key is refused");
  g = await raw("/rent?key=check-preview-key", tunnel);
  const pcookie = String(g.headers["set-cookie"] ?? "");
  // On the site's public address (PUBLIC_URL), never the server's own 127.0.0.1 behind a tunnel (Part 20). Next.js
  // shortens it to "/rent" when the request came in on that same address (as here).
  ok(g.status === 303 && [`${ctx.base}/rent`, "/rent"].includes(g.headers.location) && /dwaar_preview=/.test(pcookie) && /HttpOnly/i.test(pcookie) && /Secure/i.test(pcookie),
    `the key link sets a private cookie and drops the key from the address (${g.status} → ${g.headers.location})`);
  const pc = pcookie.split(";")[0];
  g = await raw("/rent", { ...tunnel, cookie: pc });
  ok(g.status === 200, "with the cookie, the tunnel visit works");
  g = await raw("/", { host: "abc.trycloudflare.com" });
  ok(g.status === 401, "a non-local address without the key is refused");
  g = await raw("/", { ...tunnel, "x-forwarded-host": "localhost" });
  ok(g.status === 401, "a faked X-Forwarded-Host can't pretend to be this PC");
  g = await raw("/dev/phone", { ...tunnel, cookie: pc });
  ok(g.status === 404, "the phone-link helper page is hidden from the tunnel");
  g = await raw("/dev/phone");
  ok(g.status === 200 && /Shoot with your phone/.test(g.body) && htmlProblems(g.body).length === 0, "the phone-link helper page works on this PC and is accessible");
  r = await ctx.call("", "GET", "/manifest.webmanifest");
  ok(r.status === 200 && r.body.name && r.body.icons?.length, "the app has a web manifest (add to home screen)");

  // Part 15: the installable app
  const m = r.body;
  ok(m.display === "standalone" && m.start_url?.startsWith("/") && m.scope === "/" && m.id && m.short_name && m.theme_color && m.background_color,
    "the manifest opens the app full screen from the home screen (standalone, start page, scope, colours)");
  ok(m.shortcuts?.length >= 3 && m.shortcuts.every((s) => s.url.startsWith("/")), "the app icon has shortcuts (search, shortlist, my homes…)");
  const pngSize = (b) => (b.length > 24 && b.readUInt32BE(0) === 0x89504e47 ? [b.readUInt32BE(16), b.readUInt32BE(20)] : null);
  const iconProblems = [];
  for (const want of [["192x192", "any"], ["512x512", "any"], ["512x512", "maskable"]]) {
    const icon = m.icons.find((i) => i.sizes === want[0] && i.purpose === want[1] && i.type === "image/png");
    if (!icon) { iconProblems.push(`no ${want[1]} ${want[0]} PNG`); continue; }
    const f = await ctx.call("", "GET", icon.src);
    const size = f.status === 200 ? pngSize(f.bytes) : null;
    if (!size || `${size[0]}x${size[1]}` !== want[0]) iconProblems.push(`${icon.src} is ${size ? size.join("x") : "missing"}`);
  }
  ok(iconProblems.length === 0, `install icons are real PNGs of the right sizes, including Android's maskable one${iconProblems.length ? ` — ${iconProblems.join("; ")}` : ""}`);
  const home = await page("", "/");
  const apple = home.html.match(/<link rel="apple-touch-icon" href="([^"]+)"/)?.[1];
  const appleIcon = apple ? await ctx.call("", "GET", apple) : null;
  ok(/<link rel="manifest" href="\/manifest\.webmanifest"/.test(home.html) && pngSize(appleIcon?.bytes ?? Buffer.alloc(0))?.[0] === 180 && /<meta name="apple-mobile-web-app-capable" content="yes"|<meta name="mobile-web-app-capable" content="yes"/.test(home.html),
    "pages link the manifest and the 180 px iPhone icon, and can open full screen on iPhone");
  const sw = await ctx.call("", "GET", "/sw.js");
  ok(sw.status === 200 && /javascript/.test(sw.headers.get("content-type") ?? "") && /no-cache/.test(sw.headers.get("cache-control") ?? "") && sw.headers.get("service-worker-allowed") === "/",
    "the service worker is served fresh every time, for the whole site");
  ok(/startsWith\("\/api\/"\)[^;]*\) return;/.test(sw.text) && /immutable/.test(sw.text) && /no-store\|private/.test(sw.text) && !/cache\.put\(req(uest)?,[^)]*\)[^;]*navigate/.test(sw.text),
    "the service worker never stores API answers, keeps only never-changing files, and never stores pages");
  const off = await page(renter, "/offline");
  ok(off.status === 200 && htmlProblems(off.html).length === 0 && /You(&#x27;|')re offline/.test(off.html) && !/Asha Check/.test(off.html),
    "the offline page is accessible and never contains the visitor's own details (it's stored on the phone)");
  for (const p of ["/manifest.webmanifest", "/sw.js", "/icons/icon-192.png", "/offline"]) {
    g = await raw(p, tunnel);
    if (g.status !== 200) { ok(false, `${p} should pass the phone-link gate without the key (got ${g.status})`); }
  }
  g = await raw("/", tunnel);
  ok(g.status === 401, "the app's install files pass the phone-link gate (browsers fetch them without cookies), pages still need the key");
  r = await ctx.call("", "GET", "/");
  ok(r.headers.get("x-content-type-options") === "nosniff" && /strict-origin/.test(r.headers.get("referrer-policy") ?? "") && /camera=\(self\)/.test(r.headers.get("permissions-policy") ?? ""), "security headers are set (nosniff, referrer policy, camera only on our own pages)");
  ok(/DENY|SAMEORIGIN/.test(r.headers.get("x-frame-options") ?? ""), "pages can't be framed by other sites");
}
