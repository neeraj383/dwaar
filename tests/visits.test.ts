import { test } from "node:test";
import assert from "node:assert/strict";
import { addressVisible, addressVisibleUntil, isOpenSlot, isSlotTime, istDate, istTime, istToIso, openSlots, weekdayOf, type TimeRule } from "../src/lib/visits/slots.ts";
import { HIDDEN_NUMBER, cleanMessage, hidePhones } from "../src/lib/chatText.ts";

// Monday 23 Nov 2026, 08:00 India time.
const NOW = new Date("2026-11-23T02:30:00Z");

test("India time helpers", () => {
  assert.equal(istToIso("2026-11-23", "10:30"), "2026-11-23T05:00:00.000Z");
  assert.equal(istDate("2026-11-23T20:00:00Z"), "2026-11-24"); // 1:30 am next day in India
  assert.equal(istTime("2026-11-23T05:00:00.000Z"), "10:30");
  assert.equal(weekdayOf("2026-11-23"), 1); // Monday
  assert.equal(weekdayOf("2026-11-29"), 0); // Sunday
});

test("slot times are on the half hour between 6 am and 10 pm", () => {
  assert.ok(isSlotTime("10:30"));
  assert.ok(isSlotTime("06:00") && isSlotTime("22:00"));
  for (const bad of ["10:15", "05:30", "22:30", "9:00", "ab:cd", 930, null]) assert.ok(!isSlotTime(bad), String(bad));
});

test("weekly windows make 30-minute slots that fit inside the window", () => {
  const rules: TimeRule[] = [{ kind: "weekly", weekday: 1, start_time: "18:00", end_time: "19:30" }];
  const days = openSlots(rules, { now: NOW });
  assert.equal(days.length, 2); // this Monday and next Monday (14 days)
  assert.equal(days[0].date, "2026-11-23");
  assert.deepEqual(days[0].slots.map(istTime), ["18:00", "18:30", "19:00"]);
  assert.equal(days[1].date, "2026-11-30");
});

test("slots closer than 2 hours are left out, and earlier ones today too", () => {
  const rules: TimeRule[] = [{ kind: "weekly", weekday: 1, start_time: "08:00", end_time: "11:00" }];
  const today = openSlots(rules, { now: NOW })[0];
  assert.deepEqual(today.slots.map(istTime), ["10:00", "10:30"]); // 08:00 now, so 10:00 is the first
});

test("extra dates add slots and blocked windows remove overlapping ones", () => {
  const rules: TimeRule[] = [
    { kind: "weekly", weekday: 6, start_time: "10:00", end_time: "13:00" }, // Saturdays
    { kind: "blocked", date: "2026-11-28", start_time: "11:00", end_time: "12:00" },
    { kind: "extra", date: "2026-11-25", start_time: "17:00", end_time: "18:00" }, // a Wednesday
    { kind: "blocked", date: "2026-12-05", start_time: "06:00", end_time: "22:00" }, // whole Saturday off
  ];
  const days = openSlots(rules, { now: NOW });
  const byDate = Object.fromEntries(days.map((d) => [d.date, d.slots.map(istTime)]));
  assert.deepEqual(byDate["2026-11-25"], ["17:00", "17:30"]);
  assert.deepEqual(byDate["2026-11-28"], ["10:00", "10:30", "12:00", "12:30"]);
  assert.equal(byDate["2026-12-05"], undefined);
});

test("taken slots disappear and overlapping windows don't double up", () => {
  const rules: TimeRule[] = [
    { kind: "weekly", weekday: 2, start_time: "10:00", end_time: "11:00" },
    { kind: "weekly", weekday: 2, start_time: "10:30", end_time: "11:30" },
  ];
  const taken = new Set([istToIso("2026-11-24", "10:30")]);
  const days = openSlots(rules, { now: NOW, taken, days: 2 });
  assert.deepEqual(days[0].slots.map(istTime), ["10:00", "11:00"]);
  assert.ok(isOpenSlot(days, istToIso("2026-11-24", "11:00")));
  assert.ok(!isOpenSlot(days, istToIso("2026-11-24", "10:30")));
  assert.ok(!isOpenSlot(days, istToIso("2026-11-24", "10:15")));
});

test("no rules means no slots", () => {
  assert.deepEqual(openSlots([], { now: NOW }), []);
});

test("the address shows from confirmation until the end of the day after the visit", () => {
  const slot = istToIso("2026-11-28", "10:00"); // Saturday
  assert.equal(addressVisibleUntil(slot), istToIso("2026-11-30", "00:00")); // end of Sunday, India time
  assert.ok(addressVisible({ status: "confirmed", slot_start: slot }, NOW));
  assert.ok(addressVisible({ status: "done", slot_start: slot }, new Date(istToIso("2026-11-29", "23:30"))));
  assert.ok(!addressVisible({ status: "done", slot_start: slot }, new Date(istToIso("2026-11-30", "00:00"))));
  for (const s of ["requested", "cancelled", "declined", "no_show"]) assert.ok(!addressVisible({ status: s, slot_start: slot }, NOW), s);
});

test("phone numbers are hidden, rent amounts and dates are not", () => {
  const cases: [string, number][] = [
    ["Call me on 9845012345", 1],
    ["my number +91 98450 12345 thanks", 1],
    ["+91-98450-12345 or 080 is landline", 1],
    ["9 8 4 5 0 1 2 3 4 5", 1],
    ["whatsapp 0091 9845012345", 1],
    ["two: 9845012345, 7012345678", 2],
    ["Rent is 25,000 and deposit ₹1,50,000", 0],
    ["Visit on 23/11/2026 at 10:30", 0],
    ["Flat 1203, pin 560034", 0],
    ["Number starting 5: 5845012345", 0],
  ];
  for (const [text, n] of cases) {
    const r = hidePhones(text);
    assert.equal(r.hidden, n, text);
    if (n) assert.ok(r.text.includes(HIDDEN_NUMBER) && !/\d{5}\s?\d{5}/.test(r.text), r.text);
    else assert.equal(r.text, text);
  }
});

test("messages are tidied", () => {
  assert.equal(cleanMessage("  hi   there \n\n\n\n ok "), "hi there \n\n ok");
  assert.equal(cleanMessage("   "), "");
  assert.equal(cleanMessage(42), "");
});

// ---- The visit status table ----
import { MAX_RESCHEDULES, actionsFor, moveProblem, type VisitStatus } from "../src/lib/visits/rules.ts";

const FUTURE = "2026-11-28T04:30:00.000Z"; // Sat 10:00 India time, after NOW
const PAST = "2026-11-22T04:30:00.000Z";
const v = (status: VisitStatus, awaiting: "owner" | "renter" = "owner", slot_start = FUTURE, reschedules = 0) => ({ status, awaiting, slot_start, reschedules });

test("a new request: the owner confirms, declines or suggests a time; the renter can change or cancel", () => {
  assert.deepEqual(actionsFor(v("requested"), "owner", NOW), ["confirm", "decline", "reschedule", "cancel"]);
  assert.deepEqual(actionsFor(v("requested"), "renter", NOW), ["reschedule", "cancel"]);
});

test("after the owner suggests a new time, only the renter can accept it", () => {
  assert.deepEqual(actionsFor(v("requested", "renter"), "renter", NOW), ["confirm", "reschedule", "cancel"]);
  assert.deepEqual(actionsFor(v("requested", "renter"), "owner", NOW), ["reschedule", "cancel"]);
  assert.equal(moveProblem(v("requested", "renter"), "confirm", "owner", NOW)?.status, 403);
  assert.equal(moveProblem(v("requested", "renter"), "decline", "owner", NOW)?.status, 409);
});

test("a confirmed visit: either side can move or cancel it before; only the owner marks it after", () => {
  assert.deepEqual(actionsFor(v("confirmed"), "renter", NOW), ["reschedule", "cancel"]);
  assert.deepEqual(actionsFor(v("confirmed"), "owner", NOW), ["reschedule", "cancel"]);
  assert.deepEqual(actionsFor(v("confirmed", "owner", PAST), "owner", NOW), ["done", "no_show"]);
  assert.deepEqual(actionsFor(v("confirmed", "owner", PAST), "renter", NOW), []);
  assert.equal(moveProblem(v("confirmed"), "done", "owner", NOW)?.status, 409); // not yet
  assert.equal(moveProblem(v("confirmed", "owner", PAST), "cancel", "renter", NOW)?.status, 409); // too late
  assert.equal(moveProblem(v("confirmed", "owner", PAST), "done", "renter", NOW)?.status, 403);
});

test("finished visits can't move, statuses never skip", () => {
  for (const s of ["done", "no_show", "cancelled", "declined"] as VisitStatus[]) {
    assert.deepEqual(actionsFor(v(s), "owner", NOW), [], s);
    assert.deepEqual(actionsFor(v(s), "renter", NOW), [], s);
  }
  assert.equal(moveProblem(v("requested"), "done", "owner", NOW)?.status, 409); // requested → done skips confirm
  assert.equal(moveProblem(v("cancelled"), "confirm", "owner", NOW)?.status, 409);
});

test("time changes stop after the limit; only the system expires, and only once the time has come", () => {
  assert.ok(!actionsFor(v("requested", "owner", FUTURE, MAX_RESCHEDULES), "renter", NOW).includes("reschedule"));
  assert.equal(moveProblem(v("requested"), "expire", "owner", NOW)?.status, 403);
  assert.equal(moveProblem(v("requested"), "expire", "system", NOW)?.status, 409);
  assert.equal(moveProblem(v("requested", "owner", PAST), "expire", "system", NOW), null);
  assert.equal(moveProblem(v("confirmed", "owner", PAST), "expire", "system", NOW)?.status, 409);
});
