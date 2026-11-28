import { test } from "node:test";
import assert from "node:assert/strict";
import { contactInText, isSuspiciouslyCheap, median, paymentWords } from "../src/lib/trust/text.ts";
import { SAME_PHOTO_BITS, dhashFromGray, hamming, tooPlain } from "../src/lib/trust/dhash.ts";
import { can, whoCan } from "../src/lib/adminRoles.ts";

test("payment words: token and advance requests are flagged, normal rent talk is not", () => {
  for (const t of [
    "Pay token amount of 5000 to block the flat",
    "Send the advance first to confirm, then visit",
    "Booking amount 10k required",
    "Pay on GPay before visiting",
    "My UPI id is rohan@okicici",
    "Advance payment needed",
  ]) assert.ok(paymentWords(t), t);
  for (const t of [
    "Deposit is 2 months rent, paid at agreement signing",
    "Rent 25,000, maintenance 2,500 per month",
    "Spacious 2 BHK near the lake, east facing",
  ]) assert.equal(paymentWords(t), null, t);
});

test("contact details in a description are flagged", () => {
  assert.equal(contactInText("Call 98450 12345 for details"), "phone number");
  assert.equal(contactInText("mail me at owner@gmail.com"), "email address");
  assert.equal(contactInText("see photos on www.example.com/flat"), "web link");
  assert.equal(contactInText("WhatsApp me for more"), "WhatsApp/call request");
  assert.equal(contactInText("Rent 25000, deposit 1,00,000, 3rd floor of 5"), null);
});

test("rent far below similar homes is flagged, only with enough comparisons", () => {
  assert.equal(median([10, 30, 20]), 20);
  assert.equal(median([10, 20, 30, 40]), 25);
  assert.equal(median([]), null);
  assert.deepEqual(isSuspiciouslyCheap(9000, [24000, 26000, 25000]), { median: 25000 });
  assert.equal(isSuspiciouslyCheap(13000, [24000, 26000, 25000]), null); // 52% is fine
  assert.equal(isSuspiciouslyCheap(5000, [24000, 26000]), null); // only 2 to compare
});

// A 9x8 grey "photo": a gradient with some features.
const photo = (shift = 0, noise = 0) =>
  Array.from({ length: 72 }, (_, i) => {
    const x = i % 9, y = Math.floor(i / 9);
    return Math.max(0, Math.min(255, Math.round(120 + 60 * Math.sin((x + shift) * 1.3 + y * 0.7) + 30 * Math.cos(y * 1.9) + noise * ((i * 7919) % 13 - 6))));
  });

test("photo fingerprint: the same photo matches, a different one doesn't", () => {
  const a = dhashFromGray(photo());
  assert.match(a, /^[0-9a-f]{16}$/);
  assert.equal(hamming(a, a), 0);
  const recompressed = dhashFromGray(photo(0, 1)); // tiny pixel noise, like JPEG re-saving
  assert.ok(hamming(a, recompressed) <= SAME_PHOTO_BITS, `noise changed ${hamming(a, recompressed)} bits`);
  const other = dhashFromGray(photo(3.1));
  assert.ok(hamming(a, other) > SAME_PHOTO_BITS, `different photo only ${hamming(a, other)} bits apart`);
  assert.throws(() => dhashFromGray([1, 2, 3]));
});

test("flat photos (a plain wall, darkness) are ignored for matching", () => {
  assert.ok(tooPlain(dhashFromGray(Array(72).fill(128))));
  assert.ok(!tooPlain(dhashFromGray(photo())));
});

test("admin roles: tiered permissions", () => {
  assert.ok(can("moderator", "review") && can("moderator", "moderate"));
  for (const p of ["import", "jobs", "block_users", "roles", "audit"] as const) assert.ok(!can("moderator", p), p);
  for (const p of ["review", "moderate", "import", "jobs", "block_users"] as const) assert.ok(can("operations", p), p);
  assert.ok(!can("operations", "roles") && !can("operations", "audit"));
  for (const p of ["review", "moderate", "import", "jobs", "block_users", "roles", "audit"] as const) assert.ok(can("super_admin", p), p);
  assert.ok(!can(null, "review"));
  assert.equal(whoCan("roles"), "super-admins");
  assert.equal(whoCan("jobs"), "operations staff or super-admins");
  assert.equal(whoCan("moderate"), "moderators, operations staff or super-admins");
});
