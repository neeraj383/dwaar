// Money is always whole rupees (integers). These helpers only format for display.

const inr = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });

// 25000 -> "₹25,000"   1850000 -> "₹18,50,000"
export function rupees(amount: number): string {
  return "₹" + inr.format(Math.round(amount));
}

// Short form used on cards: 185000 -> "₹1.85 L", 12500000 -> "₹1.25 Cr", 32000 -> "₹32,000"
export function rupeesShort(amount: number): string {
  if (amount >= 1_00_00_000) return "₹" + trim(amount / 1_00_00_000) + " Cr";
  if (amount >= 1_00_000) return "₹" + trim(amount / 1_00_000) + " L";
  return rupees(amount);
}

function trim(n: number): string {
  return n.toFixed(2).replace(/\.?0+$/, "");
}

// What a renter actually pays each month.
export function monthlyTotal(rent: number, maintenance: number): number {
  return rent + maintenance;
}

// Cash needed on move-in day: deposit plus the first month.
export function moveInCost(rent: number, maintenance: number, deposit: number): number {
  return deposit + rent + maintenance;
}

// "6 months' rent" style hint for the deposit.
export function depositMonths(rent: number, deposit: number): string {
  if (!rent) return "";
  const months = Math.round((deposit / rent) * 2) / 2;
  return months === 1 ? "1 month's rent" : `${months} months' rent`;
}
