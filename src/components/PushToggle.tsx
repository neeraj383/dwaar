"use client";
import { useEffect, useState } from "react";
import { disablePush, enablePush, pushState, type PushState } from "@/lib/client/push";

const HINT: Partial<Record<PushState, string>> = {
  "install-first": "On iPhone, first add Moovin to your Home Screen (Share → Add to Home Screen), then turn this on from there.",
  blocked: "Notifications are blocked for this site. Allow them in your browser's site settings, then try again.",
  unsupported: "This browser can't show notifications. Updates still arrive in your Inbox.",
};

// "Notifications on this phone" (Part 24): visit confirmations, reminders and replies, even with Moovin closed.
export function PushToggle({ compact = false }: { compact?: boolean }) {
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    pushState().then(setState, () => setState("unsupported"));
  }, []);

  async function change(next: boolean) {
    setBusy(true);
    setMsg("");
    try {
      if (next) {
        const s = await enablePush();
        setState(s);
        setMsg(s === "on" ? "Notifications are on for this device." : HINT[s] ?? "Notifications stay off.");
      } else {
        await disablePush();
        setState("off");
        setMsg("Notifications are off for this device.");
      }
    } catch (e) {
      setMsg(e instanceof Error && e.message !== "Failed to fetch" ? e.message : "You seem to be offline. Try again.");
    } finally {
      setBusy(false);
    }
  }

  if (state === null) return null;
  const canToggle = state === "on" || state === "off";
  return (
    <div className="stack" style={{ gap: 6 }}>
      <label className="check">
        <input type="checkbox" checked={state === "on"} disabled={!canToggle || busy} onChange={(e) => change(e.target.checked)} />
        <span>{compact ? "Notify me on this device" : "Notifications on this device (visit confirmations, reminders and replies)"}</span>
      </label>
      {!canToggle && HINT[state] ? <p className="tiny muted" style={{ margin: 0 }}>{HINT[state]}</p> : null}
      {msg ? <p className="small muted" role="status" style={{ margin: 0 }}>{msg}</p> : null}
    </div>
  );
}
