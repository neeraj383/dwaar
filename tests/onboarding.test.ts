import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanPrefs, ownerSetupSteps, prefsSummary, prefsToSearch, welcomeAfterLogin, type OwnerFacts } from "../src/lib/onboarding.ts";

const slugs = new Set(["hsr-layout", "koramangala"]);

test("welcome answers are checked, and anything unknown is dropped (never an error)", () => {
  assert.deepEqual(cleanPrefs({ locality: "hsr-layout", max: 40000, bhk: [3, 2, 2, 9, "1"], moveIn: "month", tenant: "family" }, slugs),
    { locality: "hsr-layout", max: 40000, bhk: [2, 3], moveIn: "month", tenant: "family" });
  assert.deepEqual(cleanPrefs({ locality: "mars", max: 12345, bhk: "2", moveIn: "yesterday", tenant: "landlord" }, slugs),
    { locality: null, max: null, bhk: [], moveIn: null, tenant: null });
  assert.deepEqual(cleanPrefs(null, slugs), { locality: null, max: null, bhk: [], moveIn: null, tenant: null });
});

test("the answers become the right search", () => {
  const p = { locality: "koramangala", max: 40000, bhk: [2, 3], moveIn: "now" as const, tenant: "family" };
  assert.equal(prefsToSearch(p, "2026-11-25"), "/rent?locality=koramangala&max=40000&bhk=2%2C3&moveBy=2026-12-02&tenant=family");
  assert.equal(prefsToSearch({ ...p, moveIn: "month" }, "2026-11-25").includes("moveBy=2026-12-26"), true);
  assert.equal(prefsToSearch({ locality: null, max: null, bhk: [], moveIn: "later", tenant: null }, "2026-11-25"), "/rent");
  assert.equal(prefsSummary(p, "Koramangala"), "2 or 3 BHK in Koramangala · up to ₹40k · within a week · for family");
  assert.equal(prefsSummary({ locality: null, max: 100000, bhk: [4], moveIn: "later", tenant: null }, null), "4+ BHK in Bengaluru · up to ₹1 L");
});

test("only a plain start leads to the welcome; saving or booking goes straight back", () => {
  for (const n of ["/", "/me", "/rent", "/rent?q=hsr"]) assert.equal(welcomeAfterLogin(n), true, n);
  for (const n of ["/listing/4?book=1", "/shortlist", "/owner", "/compare?ids=1,2"]) assert.equal(welcomeAfterLogin(n), false, n);
});

const fresh: OwnerFacts = { hasName: true, listingId: null, detailsDone: false, tour: "none", visitTimes: false, status: null, notifications: false };

test("a brand-new owner's checklist starts at describing the home", () => {
  const s = ownerSetupSteps(fresh);
  assert.equal(s.length, 7);
  assert.deepEqual(s.filter((x) => x.done).map((x) => x.key), ["name"]);
  assert.equal(s.find((x) => !x.done)!.href, "/owner/new");
});

test("each step ticks from the facts, and links to that home", () => {
  const f: OwnerFacts = { ...fresh, listingId: 7, detailsDone: true, tour: "processing", visitTimes: true, status: "draft" };
  const s = Object.fromEntries(ownerSetupSteps(f).map((x) => [x.key, x]));
  assert.equal(s.details.done, true);
  assert.equal(s.tour.done, false);
  assert.match(s.tour.hint, /building/);
  assert.equal(s.tour.href, "/owner/listings/7/capture");
  assert.equal(s.times.done, true);
  assert.equal(s.review.done, false);
  const live = ownerSetupSteps({ ...f, tour: "published", status: "live", notifications: true });
  assert.equal(live.every((x) => x.done), true, "everything done: the card goes away");
  assert.equal(ownerSetupSteps({ ...f, status: "pending_review" }).find((x) => x.key === "review")!.done, true);
});
