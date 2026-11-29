"use client";
import { useEffect, useState } from "react";

// Dark mode (Part 31). The choice is kept on this device: "auto" follows the device's setting. The inline script in the
// root layout (THEME_SCRIPT) applies it before the page paints; this switch changes it on the spot.
export const THEME_KEY = "dwaar:theme";
type Choice = "auto" | "light" | "dark";
const CSS = "/theme-dark.css?v=3";

// Runs in <head> before anything is drawn: sets data-theme and loads the dark stylesheet only when it's needed.
export const THEME_SCRIPT = `(function(){try{var c=localStorage.getItem("${THEME_KEY}")||"auto";if(c==="dark"||(c==="auto"&&matchMedia("(prefers-color-scheme: dark)").matches)){document.documentElement.setAttribute("data-theme","dark");document.write("<link rel=stylesheet id=theme-dark href=${CSS}>")}}catch(e){}})()`;

function apply(choice: Choice) {
  const dark = choice === "dark" || (choice === "auto" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  if (dark && !document.getElementById("theme-dark")) {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.id = "theme-dark";
    link.href = CSS;
    document.head.appendChild(link);
  }
  if (dark) document.documentElement.setAttribute("data-theme", "dark");
  else document.documentElement.removeAttribute("data-theme");
}

function stored(): Choice {
  try {
    const v = localStorage.getItem(THEME_KEY);
    return v === "light" || v === "dark" ? v : "auto";
  } catch {
    return "auto";
  }
}

type ThemeLabels = { look: string; auto: string; light: string; dark: string };
const THEME_EN: ThemeLabels = { look: "Look", auto: "Same as device", light: "Light", dark: "Dark" };
export function ThemeToggle({ id = "theme", labels: L = THEME_EN }: { id?: string; labels?: ThemeLabels }) {
  const [choice, setChoice] = useState<Choice>("auto");
  useEffect(() => {
    setChoice(stored());
    // "Same as device" follows the device when it switches (for example at sunset).
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => { if (stored() === "auto") apply("auto"); };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return (
    <label className="theme-toggle" htmlFor={id}>
      <span>{L.look}</span>
      <select id={id} className="select" value={choice} onChange={(e) => {
        const v = e.target.value as Choice;
        setChoice(v);
        try { localStorage.setItem(THEME_KEY, v); } catch { /* private window: applies for this page only */ }
        apply(v);
      }}>
        <option value="auto">{L.auto}</option>
        <option value="light">{L.light}</option>
        <option value="dark">{L.dark}</option>
      </select>
    </label>
  );
}
