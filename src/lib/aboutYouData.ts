import "server-only";
import { db, nowIso } from "./db";
import { HUBS } from "./commute";
import { LISTER_QUESTIONS, SEEKER_QUESTIONS, cleanAnswers, parseAbout, type AboutYou, type Question } from "./aboutYou";

// About-you answers (Part 31) in the users table. Private: only this person's pages read them.

export const WORK_HUBS = new Set(HUBS.map((h) => h.slug));

// The seeker questions with the "work" choices filled in from the commute hubs.
export function seekerQuestions(): Question[] {
  return SEEKER_QUESTIONS.map((q) => (q.key === "work" ? { ...q, choices: HUBS.map((h) => ({ value: h.slug, label: h.name })) } : q));
}
export const listerQuestions = (): Question[] => LISTER_QUESTIONS;

export function aboutOf(userId: number): AboutYou & { at: string | null } {
  const r = db().prepare("SELECT about_json, about_at FROM users WHERE id = ?").get(userId) as { about_json: string | null; about_at: string | null } | undefined;
  return { ...parseAbout(r?.about_json), at: r?.about_at ?? null };
}

// Saves one side's answers (the other side is kept). Returns what was kept after cleaning.
export function saveAbout(userId: number, side: "seeker" | "lister", input: unknown): AboutYou {
  const now = aboutOf(userId);
  const cleaned = cleanAnswers(input, side === "seeker" ? seekerQuestions() : listerQuestions(), WORK_HUBS);
  const next: AboutYou = { seeker: side === "seeker" ? cleaned : now.seeker, lister: side === "lister" ? cleaned : now.lister };
  db().prepare("UPDATE users SET about_json = ?, about_at = ? WHERE id = ?").run(JSON.stringify(next), nowIso(), userId);
  return next;
}

// "Clear my answers": removes everything we were told on /about-you.
export function clearAbout(userId: number) {
  db().prepare("UPDATE users SET about_json = NULL, about_at = NULL WHERE id = ?").run(userId);
}
