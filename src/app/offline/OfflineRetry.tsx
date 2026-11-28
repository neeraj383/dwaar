"use client";
import { useEffect } from "react";

// "Try again" reloads; coming back online reloads by itself.
export function OfflineRetry() {
  useEffect(() => {
    const back = () => { window.location.reload(); };
    window.addEventListener("online", back);
    return () => { window.removeEventListener("online", back); };
  }, []);
  return <button type="button" className="btn btn-primary btn-block" onClick={() => window.location.reload()}>Try again</button>;
}
