"use client";
import { useEffect } from "react";

// Opening the Updates tab marks them as read (the bold stays until the next visit, so you can see what's new).
export function MarkUpdatesRead({ count }: { count: number }) {
  useEffect(() => {
    if (!count) return;
    fetch("/api/inbox", { method: "POST" })
      .then(() => window.dispatchEvent(new Event("inbox-changed")))
      .catch(() => {});
  }, [count]);
  return null;
}
