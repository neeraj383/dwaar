"use client";
import { useState } from "react";

// Super-admins change someone's admin role. The server keeps at least one super-admin.
export function RoleSelect({ userId, role }: { userId: number; role: string | null }) {
  const [value, setValue] = useState(role ?? "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function change(next: string) {
    const before = value;
    setValue(next);
    setBusy(true);
    setError("");
    try {
      const r = await fetch(`/api/admin/users/${userId}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "role", role: next || null }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error ?? "Couldn't change the role.");
      window.location.reload();
    } catch (e) {
      setValue(before);
      setError(e instanceof Error && e.message !== "Failed to fetch" ? e.message : "You seem to be offline.");
      setBusy(false);
    }
  }
  return (
    <span className="stack" style={{ gap: 4 }}>
      <select className="select" style={{ minHeight: 40, width: "auto" }} aria-label="Admin role" value={value} disabled={busy} onChange={(e) => change(e.target.value)}>
        <option value="">No admin role</option>
        <option value="moderator">Moderator</option>
        <option value="operations">Operations</option>
        <option value="super_admin">Super-admin</option>
      </select>
      {error ? <span className="error-text small" role="alert">{error}</span> : null}
    </span>
  );
}
