"use client";
import Link from "next/link";
import { useEffect } from "react";
import { reportError } from "@/lib/client/reportError";

// Shown when a page hits an unexpected error. The details go to the server log, not to the person.
export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  // Reported for /admin/system (Part 23). In production the message is generic; the digest links it to the server log.
  useEffect(() => { reportError(error.digest ? new globalThis.Error(`${error.message} (digest ${error.digest})`) : error); }, [error]);
  return (
    <div className="wrap page">
      <div className="narrow card card-pad empty">
        <h1 style={{ fontSize: "1.4rem" }}>Something went wrong on our side</h1>
        <p className="muted">Sorry about that. Please try again. If it keeps happening, check your connection or come back in a few minutes.</p>
        <div className="row" style={{ justifyContent: "center" }}>
          <button className="btn btn-primary" onClick={() => reset()}>Try again</button>
          <Link href="/" className="btn btn-ghost">Go to the home page</Link>
        </div>
      </div>
    </div>
  );
}
