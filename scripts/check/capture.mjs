// Parts 3 and 4: guided capture with resumable uploads, then the tour build, the Verified rule and publishing.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { SEED, sleep } from "./lib.mjs";

export default async function capture(ctx) {
  const { ok, call, db } = ctx;
  const sharp = createRequire(path.join(ctx.appDir, "package.json"))("sharp");
  const lakshmi = await ctx.login(SEED.owners[0]);
  const rohan = await ctx.login(SEED.owners[1]);
  ok(lakshmi.cookie && rohan.cookie, "two sample owners logged in");

  // ---------- Uploads (listing 1, Lakshmi) ----------
  const L1 = 1;
  const pin = db.prepare("SELECT lat, lng FROM listings WHERE id = ?").get(L1);
  const noise = (side) => sharp(crypto.randomBytes(side * side * 3), { raw: { width: side, height: side, channels: 3 } }).jpeg({ quality: 95 }).toBuffer();
  const big = await noise(1150), small = await noise(24);
  const meta = (cid, scene, bytes, extra = {}) => ({
    listingId: L1, sceneId: scene, clientId: cid, kind: "photo", mime: "image/jpeg", bytes, sha256: extra.sha, seq: 0,
    proof: { capturedAt: new Date().toISOString(), lat: extra.lat ?? pin.lat + 0.0002, lng: extra.lng ?? pin.lng, accuracy: 12, device: "Check script", inApp: true, width: 1600, height: 1200, quality: 0.9 },
  });

  let r = await call(lakshmi.cookie, "POST", `/api/owner/listings/${L1}/capture`, { mode: "photos", rooms: [{ name: "Living room", type: "living" }, { name: "Kitchen", type: "kitchen" }, { name: "Bedroom", type: "bedroom" }] });
  ok(r.status === 200 && r.body.scenes?.length === 3, "capture starts with 3 rooms");
  const sc = r.body.scenes;
  r = await call(lakshmi.cookie, "POST", `/api/owner/listings/${L1}/capture`, { mode: "fly", rooms: [] });
  ok(r.status === 400, "unknown capture mode refused");
  r = await call(rohan.cookie, "GET", `/api/owner/listings/${L1}/capture`);
  ok(r.status === 404, "another owner can't see this capture");
  r = await call(lakshmi.cookie, "POST", `/api/owner/listings/${L1}/capture/finish`);
  ok(r.status === 409, "finish refused while rooms are empty");

  const sha = crypto.createHash("sha256").update(big).digest("hex");
  const cid = ctx.rid("big");
  r = await call(lakshmi.cookie, "POST", "/api/uploads", meta(cid, sc[0].id, big.length, { sha }));
  ok(r.status === 201 && r.body.received === 0, `upload created (chunks of ${r.body.chunkBytes} bytes)`);
  const up = r.body.uploadId, C = r.body.chunkBytes;
  for (let off = 0; off < 2 * C; off += C) r = await call(lakshmi.cookie, "PUT", `/api/uploads/${up}`, big.subarray(off, off + C), { "upload-offset": String(off) });
  ok(r.body.received === 2 * C, "2 chunks received, then the connection 'drops'");
  r = await call(lakshmi.cookie, "POST", "/api/uploads", meta(cid, sc[0].id, big.length, { sha }));
  ok(r.body.uploadId === up && r.body.received === 2 * C, "the same clientId resumes at the right offset");
  r = await call(lakshmi.cookie, "PUT", `/api/uploads/${up}`, big.subarray(0, C), { "upload-offset": "0" });
  ok(r.status === 409 && r.body.received === 2 * C, "a stale chunk gets 409 with where to continue");
  r = await call(rohan.cookie, "PUT", `/api/uploads/${up}`, big.subarray(2 * C), { "upload-offset": String(2 * C) });
  ok(r.status === 404, "another owner can't add to the upload");
  r = await call(lakshmi.cookie, "PUT", `/api/uploads/${up}`, big.subarray(2 * C), { "upload-offset": String(2 * C) });
  ok(r.status === 200 && r.body.status === "complete", "the last chunk completes it");
  const m = db.prepare("SELECT * FROM media WHERE client_id = ?").get(cid);
  ok(m.status === "ready" && fs.readFileSync(path.join(ctx.dataDir, "uploads", m.storage_key)).equals(big), "stored file is byte-for-byte identical");
  ok(m.in_app === 1 && m.gps_accuracy_m === 12 && m.proof_distance_m < 50 && !!m.received_at && /^[0-9a-f]{16}$/.test(m.phash ?? ""), `capture proof saved (${m.proof_distance_m} m from the pin) and photo fingerprint made`);
  r = await call(lakshmi.cookie, "GET", `/api/media/${m.id}`);
  ok(r.status === 200 && r.bytes.equals(big), "owner can fetch the private file");
  r = await call("", "GET", `/api/media/${m.id}`);
  ok(r.status === 401, "logged-out visitors can't fetch it");
  r = await call(rohan.cookie, "GET", `/api/media/${m.id}`);
  ok(r.status === 404, "another owner can't fetch it");

  const fake = Buffer.from("this is definitely not a jpeg file");
  r = await call(lakshmi.cookie, "POST", "/api/uploads", meta(ctx.rid("fake"), sc[1].id, fake.length));
  r = await call(lakshmi.cookie, "PUT", `/api/uploads/${r.body.uploadId}`, fake, { "upload-offset": "0" });
  ok(r.status === 400, "a file that isn't a photo is refused");
  r = await call(lakshmi.cookie, "POST", "/api/uploads", meta(ctx.rid("dmg"), sc[1].id, small.length, { sha: "0".repeat(64) }));
  r = await call(lakshmi.cookie, "PUT", `/api/uploads/${r.body.uploadId}`, small, { "upload-offset": "0" });
  ok(r.status === 409 && r.body.received === 0, "checksum mismatch restarts from 0");
  r = await call(lakshmi.cookie, "POST", "/api/uploads", meta(ctx.rid("huge"), sc[1].id, 50 * 1024 * 1024));
  ok(r.status === 400, "oversize file refused");
  r = await call(lakshmi.cookie, "POST", "/api/uploads", { ...meta(ctx.rid("exe"), sc[1].id, 100), mime: "application/x-msdownload" });
  ok(r.status === 400, "wrong file type refused");
  for (const [i, s] of [[1, sc[1]], [2, sc[2]]]) {
    r = await call(lakshmi.cookie, "POST", "/api/uploads", meta(ctx.rid(`room${i}`), s.id, small.length, i === 2 ? { lat: 13.1, lng: 77.6 } : {}));
    await call(lakshmi.cookie, "PUT", `/api/uploads/${r.body.uploadId}`, small, { "upload-offset": "0" });
  }
  ok(db.prepare("SELECT proof_distance_m FROM media WHERE scene_id = ? AND status = 'ready'").get(sc[2].id).proof_distance_m > 10_000, "a capture far from the pin is recorded with its distance");
  r = await call(lakshmi.cookie, "POST", `/api/owner/listings/${L1}/capture/finish`);
  ok(r.status === 409, "plain finish refused while a file is unfinished");
  r = await call(lakshmi.cookie, "POST", `/api/owner/listings/${L1}/capture/finish`, { skipUnfinished: true });
  ok(r.status === 200 && r.body.tourStatus === "processing", "finish (skipping the abandoned upload) → tour processing");

  // ---------- Tour build, Verified, publish (listing 2, Rohan) ----------
  const L2 = 2;
  const pin2 = db.prepare("SELECT lat, lng FROM listings WHERE id = ?").get(L2);
  const COLORS = ["#d9c2a7", "#b9cfd9", "#cdbfe0", "#c8dcc0"];
  const frame = (room, seq) => sharp(Buffer.from(`<svg width="1200" height="900" xmlns="http://www.w3.org/2000/svg"><rect width="1200" height="900" fill="${COLORS[seq % 4]}"/><rect x="${100 + seq * 30}" y="200" width="300" height="420" fill="#8a5a3c"/><rect x="700" y="150" width="260" height="200" fill="#9fc3dd"/><text x="60" y="110" font-size="64" font-family="sans-serif">${room} ${seq * 24}</text></svg>`)).jpeg({ quality: 80 }).toBuffer();
  const shoot = async (sceneId, seq, data) => {
    const body = {
      listingId: L2, sceneId, clientId: ctx.rid("t"), kind: "spin_frame", mime: "image/jpeg", bytes: data.length,
      sha256: crypto.createHash("sha256").update(data).digest("hex"), seq,
      proof: { capturedAt: new Date().toISOString(), lat: pin2.lat + 0.0001, lng: pin2.lng - 0.0001, accuracy: 9, device: "Android 14 · Chrome", inApp: true, heading: seq * 24, pitch: 90, quality: 0.9, width: 1200, height: 900 },
    };
    let x = await call(rohan.cookie, "POST", "/api/uploads", body);
    if (x.status !== 201) throw new Error("upload create failed: " + JSON.stringify(x.body));
    x = await call(rohan.cookie, "PUT", `/api/uploads/${x.body.uploadId}`, data, { "upload-offset": "0" });
    if (x.body.status !== "complete") throw new Error("upload failed: " + JSON.stringify(x.body));
  };
  const waitTour = async (status) => {
    for (let i = 0; i < 80; i++) {
      const x = await call(rohan.cookie, "GET", `/api/owner/listings/${L2}/tour`);
      if (x.body.tour?.status === status) return x.body.tour;
      await sleep(1500);
    }
    return null;
  };

  r = await call(rohan.cookie, "POST", `/api/owner/listings/${L2}/capture`, { mode: "spin", rooms: [{ name: "Living room", type: "living" }, { name: "Kitchen", type: "kitchen" }, { name: "Bedroom", type: "bedroom" }] });
  const scenes = r.body.scenes;
  ok(r.status === 200 && scenes.length === 3, "spin capture with 3 rooms");
  const junk = crypto.randomBytes(5000); junk[0] = 0xff; junk[1] = 0xd8; junk[2] = 0xff;
  try { await shoot(scenes[0].id, 0, junk); ok(false, "a corrupt JPEG was accepted"); } catch { ok(true, "a corrupt JPEG (right first bytes, garbage inside) is refused"); }
  for (const s of scenes) for (let seq = 0; seq < 15; seq++) await shoot(s.id, seq, await frame(s.name, seq));
  r = await call(rohan.cookie, "POST", `/api/owner/listings/${L2}/capture/finish`, { skipUnfinished: true });
  ok(r.status === 200, "finish → processing");
  let tour = await waitTour("ready");
  ok(!!tour, "the worker builds the tour");
  if (!tour) return;
  ok(tour.verified === true && !!tour.capturedAt, `Verified: in-app frames near the pin (${tour.verifiedReason ?? "no problems"})`);
  ok(tour.scenes.length === 3 && tour.scenes.every((s) => s.frames.length === 15 && s.frames.every((f) => f.sm && f.lg)), "3 rooms × 15 frames, each in HD and low-data sizes");
  const asset = tour.scenes[0].frames[3].lg;
  r = await call("", "GET", asset);
  ok(r.status === 404, "unpublished tour images are private");
  r = await call(rohan.cookie, "GET", asset);
  ok(r.status === 200 && !(await sharp(r.bytes).metadata()).exif, "owner sees them; the public copy has no EXIF metadata");
  r = await call("", "GET", "/api/tour-assets/../../app.db");
  ok(r.status === 404, "path tricks refused");
  r = await call(rohan.cookie, "PATCH", `/api/owner/listings/${L2}/tour`, { action: "rename", sceneId: scenes[2].id, name: "Master bedroom" });
  ok(r.body.tour?.scenes.find((s) => s.id === scenes[2].id)?.name === "Master bedroom", "owner renames a room");
  r = await call(rohan.cookie, "PATCH", `/api/owner/listings/${L2}/tour`, { action: "link", sceneId: scenes[0].id, targetId: scenes[0].id, yaw: 10 });
  ok(r.status === 400, "a room can't link to itself");
  r = await call(lakshmi.cookie, "PATCH", `/api/owner/listings/${L2}/tour`, { action: "rename", sceneId: scenes[0].id, name: "Hacked" });
  ok(r.status === 404, "another owner can't edit the tour");
  r = await call(rohan.cookie, "POST", `/api/owner/listings/${L2}/tour/publish`);
  ok(r.status === 200 && r.body.tour.status === "published", "publish");
  r = await call(rohan.cookie, "POST", `/api/owner/listings/${L2}/tour/publish`);
  ok(r.status === 409, "publishing twice refused");
  const l = db.prepare("SELECT verified_tour, tour_captured_at, lat FROM listings WHERE id = ?").get(L2);
  ok(l.verified_tour === 1 && !!l.tour_captured_at, "the listing gets the Verified badge with the capture date");
  r = await call("", "GET", tour.scenes[0].frames[0].lg);
  ok(r.status === 200 && (r.headers.get("cache-control") ?? "").includes("immutable"), "published images are public and cached");
  const pg = (await ctx.page("", `/listing/${L2}`)).html;
  ok(/Verified tour · filmed in the app/.test(pg), "public page: 'Verified tour · filmed in the app …'");
  ok(/tour-assets/.test(pg.match(/<meta property="og:image" content="([^"]+)"/)?.[1] ?? ""), "WhatsApp preview image is the tour cover");
  ok(!pg.includes(String(l.lat)), "the exact pin is still not in the page");
  r = await call(rohan.cookie, "POST", `/api/owner/listings/${L2}/tour/reshoot`, { sceneId: scenes[0].id });
  ok(r.status === 409, "a live tour can't be re-shot in place");

  // The simulator never counts as proof
  const simFrames = db.prepare("SELECT COUNT(*) n FROM media WHERE device = 'Simulator (dev only)' AND in_app = 1").get().n;
  ok(simFrames === 0, "no simulator frame is ever marked in-app");

  // ---------- Part 11: guided 3D walkthrough, two passes per room (listing 9, Fatima) ----------
  const L3 = 9;
  const fatima = await ctx.login(SEED.owners[2]);
  const pin3 = db.prepare("SELECT lat, lng FROM listings WHERE id = ?").get(L3);
  // A tiny file that looks like an MP4 (the server checks the first bytes, then copies it for the tour).
  const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from("ftypisom"), crypto.randomBytes(4000)]);
  const report = (pass) => ({ pass, seconds: 28, coveragePct: 96, fastPct: 4, uprightPct: 100, alignedPct: 92, darkPct: 0, shortSide: 1080, sensors: true, extra: "<b>not kept</b>" });
  const vid = (sceneId, pass, extra = {}) => ({
    listingId: L3, sceneId, clientId: ctx.rid("w3"), kind: "video", mime: "video/mp4", bytes: mp4.length,
    sha256: crypto.createHash("sha256").update(mp4).digest("hex"), seq: pass === "chest" ? 1 : 0,
    proof: { capturedAt: new Date().toISOString(), lat: pin3.lat, lng: pin3.lng, accuracy: 10, device: "Check script", inApp: true, width: 1920, height: 1080, quality: 90, pass, report: pass ? report(pass) : undefined },
    ...extra,
  });
  const sendVid = async (sceneId, pass) => {
    let x = await call(fatima.cookie, "POST", "/api/uploads", vid(sceneId, pass));
    if (x.status !== 201) return x;
    return call(fatima.cookie, "PUT", `/api/uploads/${x.body.uploadId}`, mp4, { "upload-offset": "0" });
  };
  r = await call(fatima.cookie, "POST", `/api/owner/listings/${L3}/capture`, { mode: "walk3d", rooms: [{ name: "Living room", type: "living" }, { name: "Bathroom", type: "bathroom" }] });
  const w3 = r.body.scenes ?? [];
  ok(r.status === 200 && w3.length === 2 && w3.every((x) => x.needed === 2 && x.mode === "walk3d"), "3D walkthrough capture starts; each room needs 2 passes");
  r = await call(fatima.cookie, "POST", "/api/uploads", { ...vid(w3[0].id, "waist"), kind: "photo", mime: "image/jpeg" });
  ok(r.status === 400, "a 3D walkthrough room refuses photos");
  r = await call(fatima.cookie, "POST", "/api/uploads", vid(w3[0].id, null));
  ok(r.status === 400 && /waist or chest/.test(r.body.error ?? ""), "a video without a pass is refused, with a clear message");
  r = await call(fatima.cookie, "POST", "/api/uploads", vid(w3[0].id, "roof"));
  ok(r.status === 400, "an unknown pass is refused");
  r = await sendVid(w3[0].id, "waist");
  ok(r.body.status === "complete", "the waist pass uploads");
  const row = db.prepare("SELECT capture_pass, pass_report FROM media WHERE scene_id = ? AND status = 'ready'").get(w3[0].id);
  const rep = JSON.parse(row?.pass_report ?? "{}");
  ok(row?.capture_pass === "waist" && rep.coveragePct === 96 && !("extra" in rep), "the pass and the phone's check are saved (unknown fields dropped)");
  r = await call(fatima.cookie, "GET", `/api/owner/listings/${L3}/capture`);
  let lr = r.body.scenes.find((x) => x.id === w3[0].id);
  ok(lr.ready === 1 && !lr.done && lr.passes.join() === "waist", "one pass done: the room isn't finished yet");
  await sendVid(w3[0].id, "waist"); // a retake of the waist pass
  r = await call(fatima.cookie, "GET", `/api/owner/listings/${L3}/capture`);
  lr = r.body.scenes.find((x) => x.id === w3[0].id);
  ok(lr.ready === 1 && !lr.done, "a retaken waist pass doesn't count as the chest pass");
  r = await call(fatima.cookie, "POST", `/api/owner/listings/${L3}/capture/finish`);
  ok(r.status === 409 && (r.body.error ?? "").includes("Living room (chest pass)"), `finish refused, naming the missing pass (${r.status}: ${r.body.error})`);
  await sendVid(w3[0].id, "chest");
  await sendVid(w3[1].id, "waist");
  await sendVid(w3[1].id, "chest");
  r = await call(fatima.cookie, "GET", `/api/owner/listings/${L3}/capture`);
  ok(r.body.scenes.every((x) => x.done) && r.body.canFinish, "both passes in every room: ready to send");
  r = await call(fatima.cookie, "POST", `/api/owner/listings/${L3}/capture/finish`);
  ok(r.status === 200 && r.body.tourStatus === "processing", "the 3D walkthrough tour is sent");
  let t3 = null;
  for (let i = 0; i < 80 && !t3; i++) {
    const x = await call(fatima.cookie, "GET", `/api/owner/listings/${L3}/tour`);
    if (x.body.tour?.status === "ready") t3 = x.body.tour;
    else await sleep(1500);
  }
  ok(!!t3 && t3.scenes.length === 2 && t3.scenes.every((x) => x.mode === "video" && x.video), "the tour builds, showing each room as a video");
  const shown = db.prepare("SELECT m.capture_pass FROM scene_frames f JOIN media m ON m.id = f.media_id WHERE f.scene_id = ?").get(w3[0].id);
  ok(shown?.capture_pass === "chest", "the tour shows the chest-height pass");

  // ---------- Parts 14 + 17: 3D rooms built by the remote GPU worker ----------
  // The check server runs THREED_MODE=remote (like the live site); this suite plays the worker on this PC.
  const WT = "check-worker-token-0123456789abcdefghij";
  const worker = (method, p, body, headers = {}) => call("", method, p, body, { authorization: `Bearer ${WT}`, ...headers });
  const tour3d = async () => (await call(fatima.cookie, "GET", `/api/owner/listings/${L3}/tour`)).body.tour;
  const demo = (n) => { const b = Buffer.alloc(n * 32); for (let i = 0; i < n; i++) { b.writeFloatLE(i / n, i * 32); b[i * 32 + 27] = 220; } return b; };
  const resultBody = (splat, meta) => { const m = Buffer.from(JSON.stringify(meta)); const h = Buffer.alloc(4); h.writeUInt32LE(m.length, 0); return Buffer.concat([h, m, splat]); };
  // Finishes the next waiting room as the worker would (claim → download both videos → result).
  const finishNext = async () => {
    const c = await worker("POST", "/api/worker/3d/claim");
    if (c.status !== 200) return null;
    for (const v of c.body.job.videos) await worker("GET", v.url);
    const done = await worker("POST", `/api/worker/3d/jobs/${c.body.job.jobId}/result`, resultBody(demo(256), { view: { position: [0, 0, 0], lookAt: [0, 0, 1], up: [0, -1, 0] }, stats: { frames: 100, joined: 60, joinedPct: 60 } }));
    return done.status === 200 ? c.body.job : null;
  };
  let t = null;
  for (let i = 0; i < 20 && !t; i++) { const x = await tour3d(); if (x?.scenes?.every((sc) => sc.three?.status === "queued")) t = x; else await sleep(500); }
  ok(!!t, "after the tour is built, each 3D walkthrough room waits for the GPU worker (remote mode)");
  r = await call("", "POST", "/api/worker/3d/claim", undefined, { authorization: "Bearer wrong-token-wrong-token-wrong-token-xx" });
  ok(r.status === 401 && /worker token/.test(r.body.error ?? ""), "a wrong worker token is refused");
  r = await call("", "POST", "/api/worker/3d/claim");
  ok(r.status === 401, "no worker token is refused");
  // Part 19: several PCs can build at once. A second claim while the first room is still building gets the other
  // room, and the home's first room comes first. Both go back to the queue for the checks below.
  const ca = (await worker("POST", "/api/worker/3d/claim")).body.job;
  const cb = (await worker("POST", "/api/worker/3d/claim")).body.job;
  const rooms3d = db.prepare("SELECT id FROM scenes WHERE tour_id = (SELECT tour_id FROM scenes WHERE id = ?) AND hidden = 0 AND capture_mode = 'walk3d' ORDER BY sort_order").all(ca?.sceneId ?? 0).map((x) => x.id);
  ok(!!ca && !!cb && ca.jobId !== cb.jobId && ca.sceneId !== cb.sceneId, "two builders claiming at the same time get different rooms");
  ok(ca?.sceneId === rooms3d[0] && cb?.sceneId === rooms3d[1], "rooms are handed out in the home's order (first room first)");
  r = await worker("POST", "/api/worker/3d/claim");
  ok(r.status === 204, "a third builder waits: every room is already taken");
  for (const j of [ca, cb]) if (j) await worker("POST", `/api/worker/3d/jobs/${j.jobId}/fail`, { reason: "Stopped for the check", footage: false });
  db.prepare("UPDATE jobs SET updated_at = ? WHERE id IN (?, ?)").run(new Date(Date.now() - 60_000).toISOString(), ca?.jobId ?? 0, cb?.jobId ?? 0); // skip the 30 s retry wait

  r = await worker("POST", "/api/worker/3d/claim");
  const j1 = r.body.job;
  ok(r.status === 200 && j1?.videos?.length === 2 && j1.videos.map((v) => v.pass).join() === "waist,chest", "the worker claims a room with its waist and chest videos");
  if (j1) {
    r = await worker("GET", j1.videos[0].url);
    ok(r.status === 200 && r.bytes.equals(mp4) && crypto.createHash("sha256").update(r.bytes).digest("hex") === j1.videos[0].sha256, "the worker downloads the private video, byte for byte, matching its checksum");
    const otherMedia = db.prepare("SELECT id FROM media WHERE listing_id = ? AND status = 'ready' LIMIT 1").get(L2).id;
    r = await worker("GET", `/api/worker/3d/media/${otherMedia}?job=${j1.jobId}`);
    ok(r.status === 404, "the worker can't download files outside its job");
    r = await call(fatima.cookie, "GET", j1.videos[0].url);
    ok(r.status === 401, "an owner's login can't use the worker download");
    await worker("POST", `/api/worker/3d/jobs/${j1.jobId}/progress`, { step: "Building the 3D room on the graphics card (a few minutes)" });
    const busy = (await tour3d()).scenes.find((sc) => sc.id === j1.sceneId);
    ok(busy?.three?.status === "running" && /graphics card/.test(busy.three.step ?? ""), "the owner sees the worker's progress");
    r = await worker("POST", `/api/worker/3d/jobs/${j1.jobId}/result`, resultBody(Buffer.alloc(33), { view: null }));
    ok(r.status === 400, "a damaged 3D file is refused");
    r = await worker("POST", `/api/worker/3d/jobs/${j1.jobId}/result`, resultBody(demo(512), { view: { position: [1, 2, 3], lookAt: [1, 2, 4], up: [0, -1, 0] }, stats: { frames: 120, joined: 90, joinedPct: 75, evil: "x" }, poses: Array.from({ length: 30 }, (_, i) => ({ name: `${String(i + 1).padStart(4, "0")}.jpg`, center: [0, 0, i * 0.1], forward: [0, 0, 1], down: [0, 1, 0] })) }));
    ok(r.status === 200 && r.body.bytes === 512 * 32, "the worker sends the finished model back");
    r = await worker("POST", `/api/worker/3d/jobs/${j1.jobId}/progress`, { step: "late" });
    ok(r.status === 409, "a finished job can't be changed again");
    const walked = (await tour3d()).scenes.find((sc) => sc.id === j1.sceneId)?.three?.walk;
    ok(walked?.stops?.length >= 5 && walked.stops.length <= 40 && walked.stops.every((x) => x.m.every((v) => v >= 0 && v <= 1)), `the 3D room has Street View-style stops along the filmed path (${walked?.stops?.length ?? 0})`);
  }
  // The second room: a footage problem ends it with the reason for the owner; the owner tries again.
  r = await worker("POST", "/api/worker/3d/claim");
  const j2 = r.body.job;
  if (j2) await worker("POST", `/api/worker/3d/jobs/${j2.jobId}/fail`, { reason: "Only 20 of 300 frames (7%) joined up. Shoot again more slowly.", footage: true });
  const failed = j2 && (await tour3d()).scenes.find((sc) => sc.id === j2.sceneId);
  ok(failed?.three?.status === "failed" && /joined up/.test(failed.three.reason ?? ""), "a footage problem from the worker reaches the owner with its reason");
  r = await worker("POST", "/api/worker/3d/claim");
  ok(r.status === 204, "nothing left to build: the worker is told to wait (204)");
  if (j2) await call(fatima.cookie, "POST", `/api/owner/listings/${L3}/tour/3d`, { sceneId: j2.sceneId });
  ok(!!(await finishNext()), "after the owner's Try again, the worker builds the room");
  const t3d = await tour3d();
  ok(t3d?.scenes?.every((sc) => sc.three?.status === "ready"), "every 3D walkthrough room now has its 3D model");
  if (t3d) {
    // The viewer gets the smaller packed .ksplat, made in the background beside the .splat (2026-11-24).
    let room = t3d.scenes[0];
    for (let i = 0; i < 20 && !/\.ksplat$/.test(room.three.splat ?? ""); i++) { await sleep(500); room = (await tour3d()).scenes[0]; }
    const master = db.prepare("SELECT splat_key FROM scene_3d WHERE scene_id = ?").get(room.id)?.splat_key ?? "";
    ok(/\/api\/tour-assets\/\d+\/\d+\/room-\d+\.ksplat$/.test(room.three.splat ?? "") && /\.splat$/.test(master) && room.three.view?.up?.length === 3, "the room shows its packed .ksplat (the .splat stays the master copy) and a first view");
    r = await call(fatima.cookie, "GET", room.three.splat);
    ok(r.status === 200 && r.bytes.length > 0 && r.bytes.length === room.three.bytes, "the owner can load the packed 3D file");
    const masterFile = await call(fatima.cookie, "GET", `/api/tour-assets/${master}`);
    ok(masterFile.status === 200 && masterFile.bytes.length % 32 === 0, "the .splat master copy is still there (32 bytes a splat)");
    r = await call("", "GET", room.three.splat);
    ok(r.status === 404, "before publishing, the 3D file is private");
    r = await call(rohan.cookie, "GET", room.three.splat);
    ok(r.status === 404, "another owner can't load it");
    // Part 33: the public 3D showcase.
    const adminC = (await ctx.login(SEED.admin)).cookie;
    r = await call(rohan.cookie, "POST", `/api/admin/scene3d/${room.id}`, { showcase: true });
    ok(r.status === 403, "only our team can put a room in the 3D showcase");
    r = await call(adminC, "POST", `/api/admin/scene3d/${room.id}`, { showcase: "yes" });
    ok(r.status === 400, "the showcase switch is on or off");
    r = await call(adminC, "POST", `/api/admin/scene3d/999999`, { showcase: true });
    ok(r.status === 404, "an unknown 3D room is refused");
    r = await call(adminC, "POST", `/api/admin/scene3d/${room.id}`, { showcase: true, title: "Check showcase room" });
    ok(r.status === 200, "our team puts a finished room in the showcase");
    let show = await ctx.page("", "/3d");
    ok(show.status === 200 && show.html.includes("Check showcase room") && show.html.includes(room.three.splat), "the public 3D showcase lists it with its model");
    ok(!/three\.module|gaussian-splats-3d/.test(show.html), "the showcase page doesn't load the 3D libraries until a room is opened");
    r = await call("", "GET", room.three.splat);
    ok(r.status === 200 && !/immutable/.test(r.headers.get("cache-control") ?? ""), "a showcase room's 3D file is public (not cached for ever), even before the tour is published");
    r = await call(adminC, "POST", `/api/admin/scene3d/${room.id}`, { showcase: false });
    r = await call("", "GET", room.three.splat);
    ok(r.status === 404, "taken out of the showcase, it's private again");
    show = await ctx.page("", "/3d");
    ok(!show.html.includes("Check showcase room"), "and it leaves the showcase page");
    ok(db.prepare("SELECT COUNT(*) n FROM admin_audit WHERE action IN ('showcase_on','showcase_off') AND target_id = ?").get(room.id).n === 2, "both switches are in the audit trail");
    r = await call(rohan.cookie, "POST", `/api/owner/listings/${L3}/tour/3d`, { sceneId: room.id });
    ok(r.status === 404, "another owner can't rebuild it");
    r = await call(rohan.cookie, "POST", `/api/owner/listings/${L2}/tour/3d`, { sceneId: scenes[0].id });
    ok(r.status === 409, "a spin room can't be built in 3D");
    r = await call(fatima.cookie, "POST", `/api/owner/listings/${L3}/tour/3d`, { sceneId: room.id });
    const rq = r.body.tour?.scenes.find((sc) => sc.id === room.id)?.three;
    ok(r.status === 200 && rq?.status === "queued" && rq.splat, "the owner can build a room's 3D again, and keeps the old model meanwhile");
    r = await call(fatima.cookie, "POST", `/api/owner/listings/${L3}/tour/3d`, { sceneId: room.id });
    ok(r.status === 409, "asking twice while it's on its way is refused");
    await finishNext();
    r = await call(fatima.cookie, "POST", `/api/owner/listings/${L3}/tour/publish`);
    const pub = (await tour3d()).scenes.find((sc) => sc.id === room.id);
    r = await call("", "GET", pub?.three?.splat ?? room.three.splat);
    ok(r.status === 200 && /immutable/.test(r.headers.get("cache-control") ?? ""), "once published, anyone can load the 3D room (cached)");
    const html = (await ctx.page("", `/listing/${L3}`)).html;
    ok(!/three\.module|gaussian-splats-3d/.test(html), "the listing page doesn't load the 3D libraries until 'View in 3D' is tapped");
  }
}
