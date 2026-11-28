// The ONE table of allowed visit status moves, and who may make each one.
// Pure (no imports) so tests can check it directly. lib/visits.ts applies it in changeVisitStatus().

export type VisitStatus = "requested" | "confirmed" | "done" | "no_show" | "cancelled" | "declined";
export type VisitRole = "renter" | "owner" | "system";
export type VisitAction = "confirm" | "decline" | "reschedule" | "cancel" | "done" | "no_show" | "expire";

export const MAX_RESCHEDULES = 3;

export type Move = {
  from: VisitStatus[];
  to: VisitStatus;
  // "awaiting" = whoever the visit is waiting on: the owner for a new request,
  // the renter when the owner suggested a new time.
  by: VisitRole[] | "awaiting";
  // before = only before the visit time; after / at_or_after = only once the time has come.
  when: "before" | "after" | "at_or_after";
  label: string;
  verb: string; // for messages: "Can't <verb> a visit that is …"
};

export const MOVES: Record<VisitAction, Move> = {
  confirm: { from: ["requested"], to: "confirmed", by: "awaiting", when: "before", label: "Confirm", verb: "confirm" },
  decline: { from: ["requested"], to: "declined", by: ["owner"], when: "before", label: "Decline", verb: "decline" },
  reschedule: { from: ["requested", "confirmed"], to: "requested", by: ["renter", "owner"], when: "before", label: "Change time", verb: "change the time of" },
  cancel: { from: ["requested", "confirmed"], to: "cancelled", by: ["renter", "owner"], when: "before", label: "Cancel", verb: "cancel" },
  done: { from: ["confirmed"], to: "done", by: ["owner"], when: "after", label: "Visited", verb: "mark as done" },
  no_show: { from: ["confirmed"], to: "no_show", by: ["owner"], when: "after", label: "Didn't come", verb: "mark as missed" },
  expire: { from: ["requested"], to: "cancelled", by: ["system"], when: "at_or_after", label: "No reply in time", verb: "close" },
};

export const VISIT_STATUS: Record<VisitStatus, string> = {
  requested: "Waiting for a reply",
  confirmed: "Confirmed",
  done: "Visited",
  no_show: "Missed",
  cancelled: "Cancelled",
  declined: "Declined",
};

type VisitState = { status: VisitStatus; awaiting: "owner" | "renter"; slot_start: string; reschedules: number };

// Why a move isn't allowed (with the HTTP code), or null when it is.
export function moveProblem(v: VisitState, action: VisitAction, role: VisitRole, now: Date): { status: number; message: string } | null {
  const m = MOVES[action];
  if (!m) return { status: 400, message: "Unknown visit action." };
  if (!m.from.includes(v.status)) return { status: 409, message: `Can't ${m.verb} a visit that is ${VISIT_STATUS[v.status].toLowerCase()}.` };
  if (m.by === "awaiting") {
    if (v.awaiting !== role) return { status: 403, message: v.awaiting === "owner" ? "Waiting for the owner to reply." : "Waiting for the renter to accept the new time." };
  } else if (!m.by.includes(role)) {
    return { status: 403, message: m.by.length === 1 && m.by[0] === "owner" ? "Only the owner can do this." : "You can't do this." };
  }
  if (action === "decline" && v.awaiting !== "owner") return { status: 409, message: "You suggested this time. Cancel it or suggest another instead." };
  if (action === "reschedule" && v.reschedules >= MAX_RESCHEDULES) {
    return { status: 409, message: `This visit's time was changed ${MAX_RESCHEDULES} times already. Cancel it and book again if needed.` };
  }
  const past = now.toISOString() >= v.slot_start;
  if (m.when === "before" && past) return { status: 409, message: "The visit time has passed." };
  if (m.when === "after" && !past) return { status: 409, message: "You can mark this after the visit time." };
  if (m.when === "at_or_after" && !past) return { status: 409, message: "This request hasn't reached its time yet." };
  return null;
}

// The buttons one person should see on a visit right now.
export function actionsFor(v: VisitState, role: "renter" | "owner", now = new Date()): VisitAction[] {
  return (Object.keys(MOVES) as VisitAction[]).filter((a) => a !== "expire" && !moveProblem(v, a, role, now));
}
