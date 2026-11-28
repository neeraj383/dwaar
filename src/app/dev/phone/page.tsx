import "@/app/capture.css";
import fs from "node:fs";
import path from "node:path";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { CopyLink } from "./CopyLink";

export const metadata: Metadata = { title: "Phone link", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const LOCAL = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

// Development helper, only on this PC: shows the phone link that `npm run phone` opened.
export default async function PhonePage() {
  const h = await headers();
  const host = (h.get("host") || "").replace(/:\d+$/, "").toLowerCase();
  if (process.env.NODE_ENV === "production" || h.has("cf-ray") || !LOCAL.has(host)) notFound();

  let link: { url: string; link: string; at: string } | null = null;
  try {
    link = JSON.parse(fs.readFileSync(path.join(process.cwd(), "data", "phone-link.json"), "utf8"));
  } catch {
    link = null;
  }

  return (
    <div className="wrap page">
      <div className="form-shell stack">
        <div>
          <span className="eyebrow">On this PC only · development</span>
          <h1 style={{ margin: "12px 0 8px" }}>Shoot with your phone</h1>
          <p className="muted" style={{ margin: 0 }}>
            Phones allow the camera and motion sensors only on a secure (https) link. The phone link opens this app on your
            phone, over Wi-Fi or mobile data. It&apos;s private: it only works with its key.
          </p>
        </div>

        {link ? (
          <div className="card card-pad stack">
            <h2 style={{ margin: 0, fontSize: "1.15rem" }}>Your phone link is open</h2>
            <CopyLink link={link.link} />
            <p className="small muted" style={{ margin: 0 }}>
              Opened {new Date(link.at).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" })}.
              It closes when you stop <code>npm run phone</code>, and the address changes each time.
            </p>
          </div>
        ) : (
          <div className="card card-pad stack">
            <h2 style={{ margin: 0, fontSize: "1.15rem" }}>No phone link open</h2>
            <p style={{ margin: 0 }}>Keep the app running, then in a second terminal run:</p>
            <pre className="code-line">npm run phone</pre>
            <p className="small muted" style={{ margin: 0 }}>Refresh this page once it prints the link.</p>
          </div>
        )}

        <div className="card card-pad stack">
          <h2 style={{ margin: 0, fontSize: "1.15rem" }}>On your phone</h2>
          <ol className="steps-list">
            <li>Open the link in Chrome (Android) or Safari (iPhone).</li>
            <li>Log in with your number. In development the code is shown on the screen.</li>
            <li>My homes → pick a home → <b>Start shooting</b> (or <b>Continue shooting</b>) → choose <b>3D walkthrough</b>.</li>
            <li>Allow the camera, location and (on iPhone) motion when asked.</li>
            <li>Keep this PC awake and online while the videos upload.</li>
          </ol>
        </div>
      </div>
    </div>
  );
}
