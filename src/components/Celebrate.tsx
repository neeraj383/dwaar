"use client";
import { useEffect } from "react";
import { celebrate } from "@/lib/client/celebrate";

// Fires one confetti burst when the page opens (Part 26). `once` names the moment: it's remembered for this tab
// session, so going back or refreshing doesn't celebrate the same thing twice.
export function Celebrate({ once }: { once: string }) {
  useEffect(() => {
    try {
      const key = `dwaar:celebrated:${once}`;
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
    } catch {
      /* storage blocked: celebrate anyway */
    }
    const t = window.setTimeout(() => { celebrate(document.querySelector("[data-celebrate]")); }, 250);
    return () => { window.clearTimeout(t); };
  }, [once]);
  return null;
}
