import { test } from "node:test";
import assert from "node:assert/strict";
import { parseListingText, readAmount, type LocalityHint } from "../src/lib/parseListingText.ts";

const LOCALITIES: LocalityHint[] = [
  { id: 1, name: "HSR Layout", landmarks: "Agara Lake, 27th Main, Silk Board" },
  { id: 2, name: "Koramangala", landmarks: "Forum Mall, Sony Signal" },
  { id: 3, name: "Thanisandra", landmarks: "Manyata Tech Park, Elements Mall" },
  { id: 4, name: "Hebbal", landmarks: "Manyata Tech Park, Hebbal Flyover" },
  { id: 5, name: "BTM Layout", landmarks: "BTM Lake, Madiwala" },
];
const TODAY = new Date("2026-11-21T10:00:00+05:30");

test("amounts in Indian styles", () => {
  assert.equal(readAmount("28", "k"), 28000);
  assert.equal(readAmount("1.5", "lakh"), 150000);
  assert.equal(readAmount("2", "L"), 200000);
  assert.equal(readAmount("32,000"), 32000);
  assert.equal(readAmount("0"), null);
});

test("typical portal-style ad", () => {
  const ad = `2BHK Semi Furnished Flat for rent in HSR Layout Sector 2.
Rent 28k, deposit 1.5 lakh, maintenance 2500.
1100 sqft, 3rd floor of 4 floors. 2 bathrooms.
Available from 1st Dec. Family preferred. Car parking, lift, power backup, cauvery water. No pets.
Call 98450 12345`;
  const { fields: f, removedPhones } = parseListingText(ad, LOCALITIES, TODAY);
  assert.equal(f.bhk, 2);
  assert.equal(f.furnishing, "semi");
  assert.equal(f.property_type, "apartment");
  assert.equal(f.rent, 28000);
  assert.equal(f.deposit, 150000);
  assert.equal(f.maintenance, 2500);
  assert.equal(f.area_sqft, 1100);
  assert.equal(f.floor, 3);
  assert.equal(f.total_floors, 4);
  assert.equal(f.bathrooms, 2);
  assert.equal(f.available_from, "2026-12-01");
  assert.deepEqual(f.tenant_prefs, ["family"]);
  assert.equal(f.pets_allowed, false);
  assert.deepEqual(f.amenities, ["parking_car", "lift", "power_backup", "cauvery_water"]);
  assert.equal(f.locality_id, 1);
  assert.equal(removedPhones, 1);
  assert.ok(!f.description!.includes("98450"), "phone number removed from description");
});

test("WhatsApp-style ad with months deposit and landmark only", () => {
  const ad = "1 RK fully furnished near Manyata Tech Park ₹14,000/month, 10 months deposit, maintenance included. Bachelors boys only. Immediate. +91-9900011122";
  const { fields: f } = parseListingText(ad, LOCALITIES, TODAY);
  assert.equal(f.bhk, 0);
  assert.equal(f.furnishing, "full");
  assert.equal(f.rent, 14000);
  assert.equal(f.deposit, 140000);
  assert.equal(f.maintenance, 0);
  assert.deepEqual(f.tenant_prefs, ["bachelor_men"]);
  assert.equal(f.available_from, "2026-11-21");
  assert.equal(f.locality_id, 3, "first locality whose landmarks mention Manyata");
});

test("independent house, ground floor, G+2, women, pets, date next year", () => {
  const ad = "Independent house 3 BHK ground floor (G+2) in BTM Layout, unfurnished. Rent: Rs. 45,000. Advance 3 lakhs. Girls / working women. Pet friendly. Available from 5 Jan.";
  const { fields: f } = parseListingText(ad, LOCALITIES, TODAY);
  assert.equal(f.property_type, "independent_house");
  assert.equal(f.bhk, 3);
  assert.equal(f.floor, 0);
  assert.equal(f.total_floors, 3);
  assert.equal(f.furnishing, "unfurnished");
  assert.equal(f.rent, 45000);
  assert.equal(f.deposit, 300000);
  assert.deepEqual(f.tenant_prefs, ["bachelor_women"]);
  assert.equal(f.pets_allowed, true);
  assert.equal(f.available_from, "2027-01-05");
  assert.equal(f.locality_id, 5);
});

test("plain 'bachelors' means both, 'parking' alone means car", () => {
  const { fields: f } = parseListingText("2 BHK for bachelors, parking available, rent 30000", LOCALITIES, TODAY);
  assert.deepEqual(f.tenant_prefs, ["bachelor_men", "bachelor_women"]);
  assert.deepEqual(f.amenities, ["parking_car"]);
});

test("text with nothing useful finds nothing", () => {
  const r = parseListingText("hello, is this still there?", LOCALITIES, TODAY);
  assert.deepEqual(r.fields, {});
  assert.deepEqual(r.found, []);
});
