// What each admin role may do (agreed with the user 2026-11-21). Pure, so tests can check it.
//   Moderator:   the review queue and reports (dismiss, clear, take down).
//   Operations:  everything a moderator can, plus imports, retrying failed jobs, blocking/unblocking accounts.
//   Super-admin: everything, plus changing admin roles and reading the audit trail.

export type AdminRole = "moderator" | "operations" | "super_admin";
export type Permission = "review" | "moderate" | "import" | "jobs" | "block_users" | "roles" | "audit";

const GRANTS: Record<AdminRole, Permission[]> = {
  moderator: ["review", "moderate"],
  operations: ["review", "moderate", "import", "jobs", "block_users"],
  super_admin: ["review", "moderate", "import", "jobs", "block_users", "roles", "audit"],
};

export const ROLE_LABEL: Record<AdminRole, string> = { moderator: "Moderator", operations: "Operations", super_admin: "Super-admin" };

export function can(role: AdminRole | null | undefined, permission: Permission): boolean {
  return !!role && GRANTS[role].includes(permission);
}

const PLURAL: Record<AdminRole, string> = { moderator: "moderators", operations: "operations staff", super_admin: "super-admins" };

// Who may do it, for error messages: "Only operations staff or super-admins can do this."
export function whoCan(permission: Permission): string {
  const roles = (Object.keys(GRANTS) as AdminRole[]).filter((r) => GRANTS[r].includes(permission)).map((r) => PLURAL[r]);
  return roles.length === 1 ? roles[0] : `${roles.slice(0, -1).join(", ")} or ${roles.at(-1)}`;
}
