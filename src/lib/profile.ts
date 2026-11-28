import "server-only";
import { AuthError, type User } from "./auth";
import { db } from "./db";

// Lets a person add their name right where it's needed (booking a visit, first message),
// instead of sending them to the account page. Returns the user with the name filled in.
export function withName(user: User, name: unknown): User {
  if (user.name) return user;
  const clean = typeof name === "string" ? name.trim().replace(/\s+/g, " ") : "";
  if (clean.length < 2 || clean.length > 60) throw new AuthError("Please add your name (2 to 60 letters) so the owner knows who you are.", 400);
  db().prepare("UPDATE users SET name = ? WHERE id = ?").run(clean, user.id);
  return { ...user, name: clean };
}

export function setWhatsappOptIn(userId: number, on: boolean) {
  db().prepare("UPDATE users SET whatsapp_opt_in = ? WHERE id = ?").run(on ? 1 : 0, userId);
}
