import { test } from "node:test";
import assert from "node:assert/strict";
import { productionProblems } from "../src/lib/prodSafety.ts";

const good = { NODE_ENV: "production", AUTH_SECRET: "x".repeat(40), PUBLIC_URL: "https://1-2-3-4.sslip.io", OTP_MODE: "dev", PREVIEW_KEY: "k".repeat(24) };

test("a safe invite-only production setup starts", () => {
  assert.deepEqual(productionProblems(good), []);
  // Real SMS (Part 24: with its MSG91 account details): open to all is fine, no preview key needed.
  assert.deepEqual(productionProblems({ ...good, OTP_MODE: "sms", MSG91_AUTH_KEY: "a", MSG91_TEMPLATE_ID: "t", PREVIEW_KEY: undefined }), []);
});

test("development is never blocked", () => {
  assert.deepEqual(productionProblems({ NODE_ENV: "development" }), []);
});

test("on-screen login codes on a public site are refused without the preview key", () => {
  const p = productionProblems({ ...good, PREVIEW_KEY: undefined });
  assert.equal(p.length, 1);
  assert.match(p[0], /PREVIEW_KEY/);
  assert.match(productionProblems({ ...good, PREVIEW_KEY: "short" }).join(" "), /too short|16\+/);
});

test("a local production test run (the perf check) may show codes", () => {
  assert.deepEqual(productionProblems({ ...good, PUBLIC_URL: "http://localhost:3300", PREVIEW_KEY: undefined }), []);
});

test("weak or example secrets, http and a missing address are refused", () => {
  assert.match(productionProblems({ ...good, AUTH_SECRET: "change-me-to-a-long-random-string" }).join(" "), /AUTH_SECRET/);
  assert.match(productionProblems({ ...good, AUTH_SECRET: "short" }).join(" "), /AUTH_SECRET/);
  assert.match(productionProblems({ ...good, PUBLIC_URL: "http://1-2-3-4.sslip.io" }).join(" "), /https/);
  assert.match(productionProblems({ ...good, PUBLIC_URL: undefined }).join(" "), /PUBLIC_URL must be set/);
});

test("the sample admin number and sample data are refused on a public site", () => {
  assert.match(productionProblems({ ...good, ADMIN_PHONES: "9876543210,9000000001" }).join(" "), /9000000001/);
  assert.deepEqual(productionProblems({ ...good, ADMIN_PHONES: "9876543210" }), []);
  assert.match(productionProblems({ ...good, SEED_SAMPLE_DATA: "1" }).join(" "), /sample homes/);
});

test("remote 3D building needs a long worker token", () => {
  assert.match(productionProblems({ ...good, THREED_MODE: "remote", WORKER_TOKEN: "short" }).join(" "), /WORKER_TOKEN/);
  assert.deepEqual(productionProblems({ ...good, THREED_MODE: "remote", WORKER_TOKEN: "w".repeat(40) }), []);
});
