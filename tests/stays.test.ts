import { test } from "node:test";
import assert from "node:assert/strict";
import { countUnits, overlaps, quote } from "../src/lib/stays/pricing.ts";
import { checkStayMove } from "../src/lib/stays/rules.ts";
import { CITIES, SHRINES, cityOf, nearestShrine } from "../src/lib/places.ts";

const prices = { price_hour: 400, price_night: 2500, price_month: 42000, min_hours: 3 };
const t = (iso: string) => new Date(iso).toISOString();

test("stay prices: whole hours, nights and 30-day months, in whole rupees", () => {
  const h = quote(prices, "hour", t("2026-12-05T10:00:00+05:30"), t("2026-12-05T14:00:00+05:30"));
  assert.deepEqual(h, { unit: "hour", count: 4, rate: 400, total: 1600, label: "4 hours" });
  const n = quote(prices, "night", t("2026-12-05T12:00:00+05:30"), t("2026-12-08T12:00:00+05:30"));
  assert.ok(typeof n === "object" && n.count === 3 && n.total === 7500);
  const m = quote(prices, "month", t("2026-12-01T12:00:00+05:30"), t("2027-01-30T12:00:00+05:30"));
  assert.ok(typeof m === "object" && m.count === 2 && m.total === 84000);
});

test("stay prices: the host's minimum and the limits, with reasons a guest can act on", () => {
  assert.match(String(quote(prices, "hour", t("2026-12-05T10:00:00Z"), t("2026-12-05T12:00:00Z"))), /shortest stay here is 3 hours/);
  assert.match(String(quote(prices, "hour", t("2026-12-05T00:00:00Z"), t("2026-12-05T13:00:00Z"))), /longest stay you can book is 12 hours/);
  assert.match(String(quote(prices, "night", t("2026-12-05T12:00:00Z"), t("2026-12-05T20:00:00Z"))), /same time on a later day/);
  assert.match(String(quote({ ...prices, price_month: null }, "month", t("2026-12-01T00:00:00Z"), t("2026-12-31T00:00:00Z"))), /isn't offered by the month/);
  assert.match(String(countUnits("hour", t("2026-12-05T12:00:00Z"), t("2026-12-05T10:00:00Z"))), /end after it starts/);
});

test("two stays clash only when their times overlap", () => {
  const a = [t("2026-12-05T12:00:00Z"), t("2026-12-07T12:00:00Z")] as const;
  assert.equal(overlaps(...a, t("2026-12-06T12:00:00Z"), t("2026-12-08T12:00:00Z")), true);
  assert.equal(overlaps(...a, t("2026-12-07T12:00:00Z"), t("2026-12-09T12:00:00Z")), false, "check-out as the next checks in");
  assert.equal(overlaps(...a, t("2026-12-01T12:00:00Z"), t("2026-12-05T12:00:00Z")), false);
});

test("stay status rules: who may do what, and when", () => {
  const b = { status: "requested" as const, start_at: t("2026-12-10T12:00:00Z"), end_at: t("2026-12-12T12:00:00Z") };
  const before = new Date("2026-12-09T00:00:00Z"), during = new Date("2026-12-11T00:00:00Z"), after = new Date("2026-12-13T00:00:00Z");
  assert.deepEqual(checkStayMove(b, "confirm", "host", before), { ok: true, to: "confirmed" });
  assert.equal((checkStayMove(b, "confirm", "guest", before) as { status: number }).status, 403);
  assert.equal((checkStayMove(b, "decline", "host", before) as { status: number }).status, 400, "a decline needs a reason");
  assert.deepEqual(checkStayMove(b, "decline", "host", before, "Family visiting that week"), { ok: true, to: "declined" });
  assert.deepEqual(checkStayMove(b, "cancel", "guest", before), { ok: true, to: "cancelled" });
  assert.equal((checkStayMove(b, "cancel", "host", before) as { status: number }).status, 409, "the host declines a request instead");
  assert.equal((checkStayMove(b, "confirm", "host", during) as { status: number }).status, 409, "too late to confirm");
  const c = { ...b, status: "confirmed" as const };
  assert.deepEqual(checkStayMove(c, "cancel", "host", before), { ok: true, to: "cancelled" });
  assert.equal((checkStayMove(c, "complete", "host", during) as { status: number }).status, 409, "not done until it ends");
  assert.deepEqual(checkStayMove(c, "complete", "host", after), { ok: true, to: "completed" });
  assert.deepEqual(checkStayMove(c, "no_show", "host", during), { ok: true, to: "no_show" });
  assert.equal((checkStayMove({ ...c, status: "completed" }, "cancel", "guest", before) as { status: number }).status, 409);
});

test("places: cities across India, a mix of faiths, and the nearest place of worship", () => {
  assert.ok(CITIES.length >= 30 && new Set(CITIES.map((c) => c.state)).size >= 15);
  assert.ok(new Set(SHRINES.map((s) => s.faith.split(" ")[0])).size >= 6, "several faiths");
  assert.ok(SHRINES.every((s) => CITIES.some((c) => c.slug === s.city)), "every place of worship is in a listed city");
  const near = nearestShrine(13.6800, 79.3500);
  assert.ok(near && near.shrine.slug === "tirumala" && near.km < 1);
  assert.equal(nearestShrine(20.0, 80.0), null, "nothing within 15 km");
  assert.equal(cityOf(12.93, 77.62)?.slug, "bengaluru");
  assert.equal(cityOf(31.63, 74.87)?.slug, "amritsar");
});
