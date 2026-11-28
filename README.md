# Dwaar · verified home tours

Dwaar ("door") is a home-finding app for India, starting in Bengaluru. Owners shoot a verified walk-through tour of
their home on their own phone in about 10 minutes; people looking for a home tour it, shortlist, compare and book a
visit, with no brokers. It also handles homes for sale and short stays (by the hour, night or month, including
religious and pilgrimage stays across India).

It is built to work on budget Android phones and patchy 4G: every renter page stays under 180 KB of JavaScript and CSS.

## What's inside

- **Renters, buyers and guests:** search with filters in the URL, a price-pin map, commute estimates, a fair-rent
  meter, shortlist and compare, visit booking with the exact address only after the owner confirms, chat with phone
  numbers hidden, stays with host confirmation, Picks for you, saved searches with alerts, dark mode, and the renter
  pages in Hindi and Kannada (plus six more languages in beta).
- **Owners:** a guided listing form, an in-browser camera with live coaching, resumable uploads, tours built on the
  server, a Verified badge only when the capture proof holds up, visit times, leads, a listing score, and 3D rooms
  (Gaussian splats) built on a GPU worker.
- **Trust and admin:** reports, auto-hide, fake-listing rules, duplicate-photo fingerprints, blocking, rate limits,
  roles, an audit trail, account deletion and a system health page.

## Run it

Needs Node.js 22 or newer (it uses Node's built-in `node:sqlite`).

```bash
npm install
cp .env.example .env.local
npm run dev
```

Open http://localhost:3000. The development database is created in `data/app.db` with sample Bengaluru homes; login
codes are shown on screen (`OTP_MODE=dev`).

- `npm test` runs the unit tests.
- `npm run check` runs the full automatic check (about 800 checks) on its own server and throwaway database.
- `npm run check:perf` builds for production and checks every renter page against the size and speed budgets.

## Status

A working prototype, not a launched service:

- SMS codes, WhatsApp messages and push notifications are stand-ins until the real accounts are set up.
- The translations are drafts and need review by native speakers.
- The privacy notice and terms are drafts that need a lawyer.
- `CLAUDE.md` is the project notebook: every rule the code follows, and what was built and tested in each part.

Sample photos on the demo homes are from Unsplash (free to use) and are always labelled as samples.

## Built with

Next.js 15 (App Router), React 19, TypeScript, SQLite through `node:sqlite`, plain CSS, Leaflet with OpenStreetMap,
sharp, three.js with a Gaussian-splat viewer. No CSS framework, no tracking.
