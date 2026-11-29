// Times are stored in UTC and shown in India time.

const IST = "Asia/Kolkata";

// "20 Nov 2026"
export function dateIN(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = iso.length === 10 ? new Date(iso + "T00:00:00+05:30") : new Date(iso);
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: IST });
}

// "20 Nov, 6:30 pm"
export function dateTimeIN(iso: string): string {
  return new Date(iso).toLocaleString("en-IN", {
    day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true, timeZone: IST,
  });
}

// "today", "yesterday", "3 days ago", "2 weeks ago"
export function daysAgo(iso: string | null | undefined, now = new Date()): string {
  if (!iso) return "";
  const days = Math.floor((now.getTime() - new Date(iso).getTime()) / 86_400_000);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 14) return `${days} days ago`;
  if (days < 60) return `${Math.floor(days / 7)} weeks ago`;
  return `${Math.floor(days / 30)} months ago`;
}

// Today's date in India as YYYY-MM-DD.
export function todayIN(now = new Date()): string {
  return now.toLocaleDateString("en-CA", { timeZone: IST });
}

// "Available now" or "From 1 Dec"
export function availableLabel(date: string | null | undefined, now = new Date()): string {
  if (!date || date <= todayIN(now)) return "Available now";
  const d = new Date(date + "T00:00:00+05:30");
  return "From " + d.toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: IST });
}

// "Sat 23 Nov, 10:30 am" (India time), for visit slots.
export function slotLabel(iso: string): string {
  const d = new Date(iso);
  const day = d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: IST });
  const time = d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: IST });
  return `${day.replace(",", "")}, ${time}`;
}

// "10:30 am" (India time).
export function timeIN(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: IST });
}

// "Today", "Tomorrow" or "Sat 23 Nov", for an India date YYYY-MM-DD.
export function dayLabel(date: string, now = new Date()): string {
  const today = todayIN(now);
  const tomorrow = todayIN(new Date(now.getTime() + 86_400_000));
  if (date === today) return "Today";
  if (date === tomorrow) return "Tomorrow";
  return new Date(date + "T12:00:00+05:30").toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: IST }).replace(",", "");
}

// The same labels in the visitor's language (2026-11-30): t() gives the words, `html` (en-IN, hi-IN…) the month names.
type Tr = (key: "time.now" | "time.from" | "time.today" | "time.yesterday" | "time.days" | "time.weeks" | "time.months", vars?: Record<string, string | number>) => string;
export function availableText(t: Tr, html: string, date: string | null | undefined, now = new Date()): string {
  if (!date || date <= todayIN(now)) return t("time.now");
  const d = new Date(date + "T00:00:00+05:30");
  return t("time.from", { date: d.toLocaleDateString(html, { day: "numeric", month: "short", timeZone: IST }) });
}
export function agoText(t: Tr, iso: string | null | undefined, now = new Date()): string {
  if (!iso) return "";
  const days = Math.floor((now.getTime() - new Date(iso).getTime()) / 86_400_000);
  if (days <= 0) return t("time.today");
  if (days === 1) return t("time.yesterday");
  if (days < 14) return t("time.days", { n: days });
  if (days < 60) return t("time.weeks", { n: Math.floor(days / 7) });
  return t("time.months", { n: Math.floor(days / 30) });
}
export function dateText(html: string, iso: string | null | undefined): string {
  if (!iso) return "";
  const d = iso.length === 10 ? new Date(iso + "T00:00:00+05:30") : new Date(iso);
  return d.toLocaleDateString(html, { day: "numeric", month: "short", year: "numeric", timeZone: IST });
}
