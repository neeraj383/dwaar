// Visit slots: turns an owner's visit times into 30-minute slots renters can book.
// Pure (no imports) so tests can run it directly. India has one time zone and no daylight saving,
// so India time is always UTC + 5:30.

export const SLOT_MINUTES = 30;
export const DAYS_AHEAD = 14;
export const LEAD_MINUTES = 120; // a visit must be booked at least 2 hours ahead
export const EARLIEST = "06:00";
export const LATEST = "22:00";

export type TimeRule = {
  kind: "weekly" | "extra" | "blocked";
  weekday?: number | null; // 0 = Sunday (weekly)
  date?: string | null; // YYYY-MM-DD (extra / blocked)
  start_time: string; // HH:MM India time
  end_time: string;
};

export type SlotDay = { date: string; slots: string[] }; // slots are UTC ISO start times

const IST_MS = 330 * 60_000;

// "2026-11-23" + "10:30" (India time) -> UTC ISO string.
export function istToIso(date: string, time: string): string {
  return new Date(`${date}T${time}:00+05:30`).toISOString();
}

// UTC ISO -> India date "YYYY-MM-DD".
export function istDate(iso: string): string {
  return new Date(new Date(iso).getTime() + IST_MS).toISOString().slice(0, 10);
}

// UTC ISO -> India time "HH:MM".
export function istTime(iso: string): string {
  return new Date(new Date(iso).getTime() + IST_MS).toISOString().slice(11, 16);
}

// Day of the week (0 = Sunday) of an India date.
export function weekdayOf(date: string): number {
  return new Date(`${date}T12:00:00+05:30`).getUTCDay();
}

export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const toTime = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

// A valid HH:MM on the half hour, between 06:00 and 22:00.
export function isSlotTime(t: unknown): t is string {
  if (typeof t !== "string" || !/^\d{2}:\d{2}$/.test(t)) return false;
  const m = toMin(t);
  return m % SLOT_MINUTES === 0 && m >= toMin(EARLIEST) && m <= toMin(LATEST);
}

// Every slot start (India "HH:MM") that fits fully inside a window.
function slotsIn(start: string, end: string): string[] {
  const out: string[] = [];
  for (let m = toMin(start); m + SLOT_MINUTES <= toMin(end); m += SLOT_MINUTES) out.push(toTime(m));
  return out;
}

// The open slots for the next DAYS_AHEAD days.
// - weekly windows repeat on their weekday; extra windows add to one date;
// - blocked windows remove any slot that overlaps them;
// - slots less than LEAD_MINUTES from now, and slots in `taken`, are left out.
export function openSlots(rules: TimeRule[], opts: { now: Date; taken?: Set<string>; days?: number; leadMinutes?: number }): SlotDay[] {
  const { now, taken = new Set(), days = DAYS_AHEAD, leadMinutes = LEAD_MINUTES } = opts;
  const earliest = now.getTime() + leadMinutes * 60_000;
  const today = istDate(now.toISOString());
  const out: SlotDay[] = [];
  for (let i = 0; i < days; i++) {
    const date = addDays(today, i);
    const wd = weekdayOf(date);
    const times = new Set<string>();
    for (const r of rules) {
      if ((r.kind === "weekly" && r.weekday === wd) || (r.kind === "extra" && r.date === date)) {
        for (const t of slotsIn(r.start_time, r.end_time)) times.add(t);
      }
    }
    for (const r of rules) {
      if (r.kind !== "blocked" || r.date !== date) continue;
      for (const t of [...times]) {
        const s = toMin(t);
        if (s < toMin(r.end_time) && s + SLOT_MINUTES > toMin(r.start_time)) times.delete(t);
      }
    }
    const slots = [...times]
      .sort()
      .map((t) => istToIso(date, t))
      .filter((iso) => new Date(iso).getTime() >= earliest && !taken.has(iso));
    if (slots.length) out.push({ date, slots });
  }
  return out;
}

// Whether an ISO time is one of the open slots.
export function isOpenSlot(days: SlotDay[], iso: string): boolean {
  return days.some((d) => d.slots.includes(iso));
}

// The exact address is shown from confirmation until the end of the day after the visit (India time).
export function addressVisibleUntil(slotStart: string): string {
  return istToIso(addDays(istDate(slotStart), 2), "00:00");
}

export function addressVisible(v: { status: string; slot_start: string }, now: Date): boolean {
  return (v.status === "confirmed" || v.status === "done") && now.toISOString() < addressVisibleUntil(v.slot_start);
}
