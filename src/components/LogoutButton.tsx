"use client";
import { useState } from "react";
import { disablePush } from "@/lib/client/push";

// Ends the session and goes back to the home page.
export function LogoutButton() {
  const [busy, setBusy] = useState(false);
  async function logout() {
    setBusy(true);
    // This browser stops getting this person's notifications (a shared phone mustn't show them to the next person).
    await disablePush().catch(() => {});
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.href = "/";
  }
  return (
    <button className="btn btn-ghost" onClick={logout} disabled={busy}>
      {busy ? "Logging out…" : "Log out"}
    </button>
  );
}
