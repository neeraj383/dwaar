// Onboarding (Part 25), the parts with no database: what a new renter told us they're looking for, turned into a
// search, and the owner's "Get your home live" checklist worked out from facts. Pure, so the tests check them.
import { toQuery } from "./searchFilters.ts";

export type MoveIn = "now" | "month" | "later";
export type SearchPrefs = { locality: string | null; max: number | null; bhk: number[]; moveIn: MoveIn | null; tenant: string | null };

export const BUDGETS = [15_000, 25_000, 40_000, 60_000, 100_000] as const;
export const MOVE_IN: Record<MoveIn, string> = { now: "Within a week", month: "Within a month", later: "Just looking" };
export const WHO: Record<string, string> = { family: "Family", bachelor_men: "Bachelor (men)", bachelor_women: "Bachelor (women)", company: "Company lease" };

// Checks what the welcome screen sent. Unknown values are dropped (never an error): the person can always skip.
export function cleanPrefs(input: unknown, knownSlugs: Set<string>): SearchPrefs {
  const o = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const locality = typeof o.locality === "string" && knownSlugs.has(o.locality) ? o.locality : null;
  const max = typeof o.max === "number" && (BUDGETS as readonly number[]).includes(o.max) ? o.max : null;
  const bhk = Array.isArray(o.bhk) ? [...new Set(o.bhk.filter((b): b is number => Number.isInteger(b) && b >= 1 && b <= 4))].sort() : [];
  const moveIn = typeof o.moveIn === "string" && o.moveIn in MOVE_IN ? (o.moveIn as MoveIn) : null;
  const tenant = typeof o.tenant === "string" && o.tenant in WHO ? o.tenant : null;
  return { locality, max, bhk, moveIn, tenant };
}

function plusDays(date: string, n: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// The search the person's answers mean, as a /rent address. today is India's date (YYYY-MM-DD).
export function prefsToSearch(p: SearchPrefs, today: string): string {
  const moveBy = p.moveIn === "now" ? plusDays(today, 7) : p.moveIn === "month" ? plusDays(today, 31) : null;
  return `/rent${toQuery({ locality: p.locality ?? "", max: p.max, bhk: p.bhk, moveBy, tenant: p.tenant })}`;
}

// One line for "Homes for you": "2 or 3 BHK in HSR Layout · up to ₹40k · within a month".
export function prefsSummary(p: SearchPrefs, areaName: string | null): string {
  const bhk = p.bhk.length ? `${p.bhk.map((b) => (b === 4 ? "4+" : String(b))).join(" or ")} BHK` : "Homes";
  const parts = [`${bhk} in ${areaName ?? "Bengaluru"}`];
  if (p.max) parts.push(`up to ${p.max >= 100_000 ? `₹${p.max / 100_000} L` : `₹${p.max / 1000}k`}`);
  if (p.moveIn && p.moveIn !== "later") parts.push(MOVE_IN[p.moveIn].toLowerCase());
  if (p.tenant) parts.push(`for ${WHO[p.tenant].toLowerCase()}`);
  return parts.join(" · ");
}

// Only a plain start sends a new renter to /welcome; someone who logged in to save a home or book a visit goes
// straight back to it (they can fill in /welcome later from My renting).
export function welcomeAfterLogin(next: string): boolean {
  const path = next.split(/[?#]/)[0];
  return path === "/" || path === "/me" || path === "/rent";
}

// ----- The owner's checklist -----

export type OwnerFacts = {
  hasName: boolean;
  listingId: number | null; // the home the checklist is about: the newest one that isn't rented or expired
  detailsDone: boolean; // nothing missing before it can be sent for review
  tour: "none" | "draft" | "processing" | "ready" | "published" | "failed";
  visitTimes: boolean;
  status: string | null; // that home's status
  notifications: boolean; // push on any device, or WhatsApp updates
};

export type SetupStep = { key: string; label: string; done: boolean; href: string; hint: string };

export function ownerSetupSteps(f: OwnerFacts): SetupStep[] {
  const base = f.listingId ? `/owner/listings/${f.listingId}` : null;
  const sent = !!f.status && f.status !== "draft";
  const live = ["live", "paused", "rented"].includes(f.status ?? "");
  return [
    { key: "name", label: "Add your name", done: f.hasName, href: "/account", hint: "Renters see it in chats." },
    {
      key: "details", label: "Describe your home", done: !!f.listingId && (f.detailsDone || sent),
      href: base ? `${base}/edit` : "/owner/new", hint: "Rent, size, the map pin and what's nearby. About 3 minutes.",
    },
    {
      key: "tour", label: "Shoot the tour", done: f.tour === "ready" || f.tour === "published",
      href: base ? `${base}/capture` : "/owner/new",
      hint: f.tour === "processing" ? "We're building it now." : f.tour === "failed" ? "The last build failed. Shoot it again." : "Walk through each room with your phone. About 10 minutes.",
    },
    { key: "times", label: "Set visit times", done: f.visitTimes, href: base ? `${base}/visit-times` : "/owner/new", hint: "Renters book a slot that suits you." },
    { key: "review", label: "Send it for review", done: sent, href: base ?? "/owner/new", hint: "Our team checks it, usually within a day." },
    { key: "live", label: "Go live", done: live, href: base ?? "/owner/new", hint: "Then share your link on WhatsApp." },
    { key: "notify", label: "Get told about new renters", done: f.notifications, href: "/account", hint: "Notifications on your phone, or WhatsApp." },
  ];
}
