// Short-stay booking status rules (Part 30). ONE table, like visits: every change goes through changeStayStatus(), which
// writes stay_status_history in the same transaction. Pure, unit-tested.
//
// Agreed with the user (2026-11-27): the guest asks, the HOST CONFIRMS, and the guest pays at the home.
//   requested → confirmed   host, before the stay starts (overlapping requests are then declined for the host)
//   requested → declined    host, before it starts, with a reason
//   requested → cancelled   guest (or the system when nobody answered before it started)
//   confirmed → cancelled   guest or host, before it starts
//   confirmed → completed   host, after the stay ends
//   confirmed → no_show     host, after it starts
// Anything else is refused (409), the wrong person gets 403.

export type StayStatus = "requested" | "confirmed" | "declined" | "cancelled" | "completed" | "no_show";
export type StayAction = "confirm" | "decline" | "cancel" | "complete" | "no_show";
export type StayActor = "guest" | "host" | "system";
export const ACTIVE_STAY: StayStatus[] = ["requested", "confirmed"];

export const STAY_STATUS_LABEL: Record<StayStatus, string> = {
  requested: "Waiting for the host", confirmed: "Confirmed", declined: "Declined", cancelled: "Cancelled",
  completed: "Stayed", no_show: "No-show",
};

type Rule = { from: StayStatus[]; to: StayStatus; who: StayActor[]; when: "before_start" | "after_start" | "after_end"; reason?: boolean };
const RULES: Record<StayAction, Rule> = {
  confirm: { from: ["requested"], to: "confirmed", who: ["host"], when: "before_start" },
  decline: { from: ["requested"], to: "declined", who: ["host"], when: "before_start", reason: true },
  cancel: { from: ["requested", "confirmed"], to: "cancelled", who: ["guest", "host", "system"], when: "before_start" },
  complete: { from: ["confirmed"], to: "completed", who: ["host"], when: "after_end" },
  no_show: { from: ["confirmed"], to: "no_show", who: ["host"], when: "after_start" },
};

export type StayCheck = { ok: true; to: StayStatus } | { ok: false; status: 403 | 409 | 400; error: string };

export function checkStayMove(
  b: { status: StayStatus; start_at: string; end_at: string },
  action: StayAction, actor: StayActor, now: Date, reason?: string,
): StayCheck {
  const r = RULES[action];
  if (!r) return { ok: false, status: 400, error: "That isn't something you can do to a booking." };
  if (!r.who.includes(actor)) {
    // The guest can't confirm; the host can't cancel a request (they decline it instead).
    return { ok: false, status: 403, error: actor === "guest" ? "Only the host can do that." : "Only the guest can do that." };
  }
  if (actor === "host" && action === "cancel" && b.status === "requested") {
    return { ok: false, status: 409, error: "Decline the request instead, with a short reason for the guest." };
  }
  if (!r.from.includes(b.status)) return { ok: false, status: 409, error: `This booking is ${STAY_STATUS_LABEL[b.status].toLowerCase()}, so it can't be ${r.to === "no_show" ? "marked a no-show" : r.to} now.` };
  const t = now.getTime(), start = Date.parse(b.start_at), end = Date.parse(b.end_at);
  if (r.when === "before_start" && t >= start) return { ok: false, status: 409, error: "The stay has already started." };
  if (r.when === "after_start" && t < start) return { ok: false, status: 409, error: "You can mark a no-show once the stay has started." };
  if (r.when === "after_end" && t < end) return { ok: false, status: 409, error: "You can mark a stay done once it has ended." };
  if (r.reason && !(reason && reason.trim().length >= 3)) return { ok: false, status: 400, error: "Add a short reason for the guest." };
  return { ok: true, to: r.to };
}
