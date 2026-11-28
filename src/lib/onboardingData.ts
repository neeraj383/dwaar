import "server-only";
import { db, nowIso } from "./db";
import { missingForSubmit } from "./listingInput";
import type { ListingFields } from "./listingInput";
import { cleanPrefs, ownerSetupSteps, type OwnerFacts, type SearchPrefs, type SetupStep } from "./onboarding";

// Onboarding (Part 25) from the tables: a renter's saved answers, and the facts behind an owner's checklist.

export function localitySlugs(): Set<string> {
  return new Set((db().prepare("SELECT slug FROM localities").all() as { slug: string }[]).map((r) => r.slug));
}

export function searchPrefsOf(userId: number): { prefs: SearchPrefs | null; onboarded: boolean } {
  const r = db().prepare("SELECT search_prefs, onboarded_at FROM users WHERE id = ?").get(userId) as { search_prefs: string | null; onboarded_at: string | null } | undefined;
  let prefs: SearchPrefs | null = null;
  try {
    prefs = r?.search_prefs ? cleanPrefs(JSON.parse(r.search_prefs), localitySlugs()) : null;
  } catch {
    prefs = null;
  }
  return { prefs, onboarded: !!r?.onboarded_at };
}

// Saves the answers (or just "skipped" when prefs is null) and marks the welcome done.
export function finishWelcome(userId: number, prefs: SearchPrefs | null) {
  db().prepare("UPDATE users SET search_prefs = COALESCE(?, search_prefs), onboarded_at = ? WHERE id = ?")
    .run(prefs ? JSON.stringify(prefs) : null, nowIso(), userId);
}

export function ownerFacts(userId: number): OwnerFacts {
  const conn = db();
  const u = conn.prepare("SELECT name, whatsapp_opt_in FROM users WHERE id = ?").get(userId) as { name: string | null; whatsapp_opt_in: number };
  const pushOn = !!conn.prepare("SELECT 1 FROM push_subscriptions WHERE user_id = ?").get(userId);
  const l = conn
    .prepare(`SELECT * FROM listings WHERE owner_id = ? AND status NOT IN ('rented','expired')
              ORDER BY CASE status WHEN 'live' THEN 0 ELSE 1 END, updated_at DESC LIMIT 1`)
    .get(userId) as (ListingFields & { id: number; status: string }) | undefined;
  const tour = l
    ? (conn.prepare("SELECT status FROM tours WHERE listing_id = ? ORDER BY CASE status WHEN 'published' THEN 0 ELSE 1 END, version DESC LIMIT 1").get(l.id) as { status: OwnerFacts["tour"] } | undefined)?.status ?? "none"
    : "none";
  const visitTimes = l ? !!conn.prepare("SELECT 1 FROM availability WHERE listing_id = ? AND kind IN ('weekly','extra')").get(l.id) : false;
  return {
    hasName: !!u?.name?.trim(),
    listingId: l?.id ?? null,
    detailsDone: l ? missingForSubmit({ ...l }).length === 0 : false,
    tour,
    visitTimes,
    status: l?.status ?? null,
    notifications: pushOn || !!u?.whatsapp_opt_in,
  };
}

export function ownerSetup(userId: number): { steps: SetupStep[]; done: number } {
  const steps = ownerSetupSteps(ownerFacts(userId));
  return { steps, done: steps.filter((s) => s.done).length };
}
