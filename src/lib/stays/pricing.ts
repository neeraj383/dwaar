// Short stays (Part 30): what a stay costs. Pure, unit-tested. Money is whole rupees; no fees are added by us, and the
// guest pays the host at the home (the user's choice, 2026-11-27), so the total here is exactly what the host charges.
//
// - By the hour: whole hours, at least the host's minimum (3 by default), at most 12 in one booking.
// - By the night: check-in day to check-out day; at least 1 night, at most 30.
// - By the month: whole months of 30 days; 1 to 11 months (an 11-month stay is the usual Indian lease limit).

export type StayUnit = "hour" | "night" | "month";
export const STAY_UNITS: Record<StayUnit, string> = { hour: "By the hour", night: "By the night", month: "By the month" };
export const LIMITS = { hour: [1, 12], night: [1, 30], month: [1, 11] } as const;

export type StayPrices = { price_hour: number | null; price_night: number | null; price_month: number | null; min_hours: number };

export type Quote = { unit: StayUnit; count: number; rate: number; total: number; label: string };

export function unitLabel(unit: StayUnit, n: number): string {
  const one = { hour: "hour", night: "night", month: "month" }[unit];
  return `${n} ${one}${n === 1 ? "" : "s"}`;
}

// How many hours, nights or months between two times (ISO strings), or an error to show.
export function countUnits(unit: StayUnit, startIso: string, endIso: string): number | string {
  const start = Date.parse(startIso), end = Date.parse(endIso);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return "Pick when the stay starts and ends.";
  if (end <= start) return "The stay has to end after it starts.";
  const ms = end - start;
  if (unit === "hour") {
    if (ms % 3_600_000) return "Hourly stays are booked in whole hours.";
    return ms / 3_600_000;
  }
  if (unit === "night") {
    if (ms % 86_400_000) return "Nightly stays run from one check-in time to the same time on a later day.";
    return ms / 86_400_000;
  }
  if (ms % (30 * 86_400_000)) return "Monthly stays are booked in whole months of 30 days.";
  return ms / (30 * 86_400_000);
}

// The price of a stay, or an error a guest can act on.
export function quote(prices: StayPrices, unit: StayUnit, startIso: string, endIso: string): Quote | string {
  const rate = unit === "hour" ? prices.price_hour : unit === "night" ? prices.price_night : prices.price_month;
  if (!rate) return `This home isn't offered ${STAY_UNITS[unit].toLowerCase()}.`;
  const count = countUnits(unit, startIso, endIso);
  if (typeof count === "string") return count;
  const [min, max] = LIMITS[unit];
  const floor = unit === "hour" ? Math.max(min, prices.min_hours || 1) : min;
  if (count < floor) return `The shortest stay here is ${unitLabel(unit, floor)}.`;
  if (count > max) return `The longest stay you can book is ${unitLabel(unit, max)}.`;
  return { unit, count, rate, total: rate * count, label: unitLabel(unit, count) };
}

// Two stays clash when their times overlap (touching end-to-start is fine: one checks out as the next checks in).
export function overlaps(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
  return Date.parse(aStart) < Date.parse(bEnd) && Date.parse(bStart) < Date.parse(aEnd);
}
