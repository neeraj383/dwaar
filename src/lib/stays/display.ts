// How a stay's price is shown (Part 30). Pure. The cheapest-sounding unit leads: a night if offered, else an hour, else
// a month, so cards compare like with like.
import type { StayUnit } from "./pricing.ts";

type Prices = { price_hour?: number | null; price_night?: number | null; price_month?: number | null };

export function leadStayPrice(p: Prices): { unit: StayUnit; rate: number } | null {
  if (p.price_night) return { unit: "night", rate: p.price_night };
  if (p.price_hour) return { unit: "hour", rate: p.price_hour };
  if (p.price_month) return { unit: "month", rate: p.price_month };
  return null;
}

export function offeredUnits(p: Prices): StayUnit[] {
  return (["hour", "night", "month"] as StayUnit[]).filter((u) => (u === "hour" ? p.price_hour : u === "night" ? p.price_night : p.price_month));
}

export const PER: Record<StayUnit, string> = { hour: "/ hour", night: "/ night", month: "/ month" };
