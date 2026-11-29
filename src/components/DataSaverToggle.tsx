"use client";
import { useEffect, useState } from "react";

export const DATA_SAVER_KEY = "dataSaver";

// True when the renter turned Data saver on (remembered on this phone).
export function dataSaverOn(): boolean {
  try {
    return localStorage.getItem(DATA_SAVER_KEY) === "1";
  } catch {
    return false;
  }
}

// "Data saver": tours open as a cover photo first and load small pictures, to save mobile data.
export function DataSaverToggle({ label = "Data saver: open tours as a photo first and load smaller pictures" }: { label?: string }) {
  const [on, setOn] = useState(false);
  useEffect(() => setOn(dataSaverOn()), []);
  return (
    <label className="check" style={{ color: "inherit" }}>
      <input type="checkbox" checked={on} onChange={(e) => {
        setOn(e.target.checked);
        try { localStorage.setItem(DATA_SAVER_KEY, e.target.checked ? "1" : "0"); } catch {}
      }} />
      <span>{label}</span>
    </label>
  );
}
