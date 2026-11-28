// Fair-rent meter (Part 28): how a home's monthly total (rent + maintenance) compares with similar live homes, meaning
// the same locality and the same size. Pure, so the listing page, compare and the tests agree.
//
// Needs at least 3 other homes to compare with; otherwise it says so rather than guessing. Within 5% of the usual
// (median) total counts as "about usual". Amounts are rounded to ₹500 so it never looks more exact than it is.

export const MIN_COMPARABLE = 3;
export const USUAL_BAND = 0.05;

export type FairRent =
  | { verdict: "few"; n: number }
  | { verdict: "below" | "usual" | "above"; n: number; median: number; diff: number; pct: number };

export function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
}

// total: this home's rent + maintenance. others: the same for comparable live homes (NOT including this one).
export function fairRent(total: number, others: number[]): FairRent {
  const xs = others.filter((x) => Number.isFinite(x) && x > 0);
  if (xs.length < MIN_COMPARABLE) return { verdict: "few", n: xs.length };
  const med = median(xs);
  const diff = Math.round((total - med) / 500) * 500;
  const pct = med ? (total - med) / med : 0;
  const verdict = Math.abs(pct) <= USUAL_BAND ? "usual" : pct < 0 ? "below" : "above";
  return { verdict, n: xs.length, median: med, diff, pct: Math.round(pct * 100) };
}
