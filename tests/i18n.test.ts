import { test } from "node:test";
import assert from "node:assert/strict";
import { LOCALES, MESSAGES, isLocale, placeholders, translator, type Locale } from "../src/lib/i18n/index.ts";
import { en } from "../src/lib/i18n/en.ts";

const keys = Object.keys(en) as (keyof typeof en)[];
const locales = Object.keys(LOCALES) as Locale[];

test("languages: Hindi and Kannada translate every renter-page message", () => {
  for (const l of locales.filter((x) => LOCALES[x].full)) {
    const missing = keys.filter((k) => !MESSAGES[l][k]);
    assert.deepEqual(missing, [], `${l} is missing ${missing.join(", ")}`);
  }
  assert.ok(LOCALES.hi.full && LOCALES.kn.full);
});

test("languages: the other six cover the core set (header, bottom bar, footer, home top, search, card prices)", () => {
  const core = ["nav.rent", "nav.login", "bn.home", "bn.search", "foot.noToken", "lang.label", "lang.beta", "lang.suggest", "home.h1a", "home.h1b", "home.search",
    "rent.tabRent", "rent.tabBuy", "rent.tabStay", "rent.allRent", "rent.nearRent", "card.month", "card.toMoveIn", "per.night"] as const;
  for (const l of ["ta", "te", "mr", "bn", "ml", "gu"] as Locale[]) {
    const missing = core.filter((k) => !MESSAGES[l][k]);
    assert.deepEqual(missing, [], `${l} is missing ${missing.join(", ")}`);
  }
});

test("languages: no unknown keys, the same {placeholders} as English, and nothing left as English by mistake", () => {
  for (const l of locales) {
    for (const [k, v] of Object.entries(MESSAGES[l])) {
      assert.ok(k in en, `${l} has an unknown key ${k}`);
      assert.deepEqual(placeholders(v!), placeholders(en[k as keyof typeof en]), `${l}.${k} placeholders`);
      if (l !== "en") assert.ok(!/^[A-Za-z][A-Za-z ,.'’]+$/.test(v!) || /BHK|WhatsApp/.test(v!), `${l}.${k} looks untranslated: ${v}`);
    }
  }
});

test("languages: t() fills placeholders and falls back to English", () => {
  assert.equal(translator("hi")("card.toMoveIn", { amount: "₹1.2 L" }), "शिफ़्ट होने के लिए ₹1.2 L");
  assert.equal(translator("ta")("ld.keyFacts"), en["ld.keyFacts"], "a key Tamil doesn't have yet is English");
  assert.equal(translator("en")("count.homes", { n: 3 }), "3 homes");
  assert.ok(isLocale("kn") && !isLocale("fr") && !isLocale(undefined));
  for (const l of locales) assert.match(LOCALES[l].html, /^[a-z]{2}-IN$/);
});
