import type { Metadata } from "next";
import Link from "next/link";
import { ShootGuide } from "@/components/capture/ShootGuide";
import { appName } from "@/components/Logo";

const base = () => process.env.PUBLIC_URL || "http://localhost:3000";

export const metadata: Metadata = {
  title: "How to shoot a home tour on your phone",
  description: "Four simple rules, a 15-second practice and a checklist. Shoot a tour renters trust in about 10 minutes, no photographer needed.",
  openGraph: {
    title: "How to shoot a home tour on your phone",
    description: "Four simple rules and a 15-second practice. About 10 minutes, no photographer needed.",
    type: "article",
    url: `${base()}/how-to-shoot`,
    siteName: appName(),
  },
};

const CHECKLIST = [
  "Switch on every light and open the curtains. Turn the fans off.",
  "Put away anything private: documents, family photos, valuables.",
  "Ask family to step out of the room you're shooting.",
  "Phone charged to at least half. Wi-Fi is best; mobile data works too.",
  "Be at the home itself. That's how your tour gets the Verified badge.",
];

const MODES = [
  { title: "360° room spins (best)", tips: ["Stand in the middle of the room.", "Hold the phone upright at chest height.", "Turn slowly on the spot until the ring on screen is full. The phone takes the photos for you."] },
  { title: "3D walkthrough (new)", tips: ["Each room twice: first with the phone upright at your waist, then at your chest.", "Line up the level on screen, then walk slowly along the walls, pointing into the room.", "The app checks each take. If it says retake, it tells you exactly what to fix."] },
  { title: "Walkthrough video", tips: ["One room at a time, 30 to 60 seconds each.", "Walk slowly along the walls, pointing the phone into the room.", "Keep the needle on the meter in the green. Never turn the phone sideways."] },
  { title: "Quick photos", tips: ["Stand in each corner and take one photo towards the opposite corner.", "3 to 6 photos a room, so every wall is seen.", "Retake anything the app says is dark or blurry."] },
];

const FAQ = [
  { q: "How long does it take?", a: "About 10 minutes for a 2 BHK: roughly a minute a room, plus the bathrooms and balcony." },
  { q: "How much data does it use?", a: "Roughly 5 MB a room for spins and up to 20 MB a room for video. You can choose to upload only on Wi-Fi; the app keeps your shots safe until then." },
  { q: "Is my address shown to renters?", a: "No. Renters see the area only. Your exact address is shared only with a renter whose visit you confirm, and your phone number is never shown." },
  { q: "Can I use a video I shot earlier?", a: "Yes. In a 3D walkthrough or video room, tap “Upload … I already shot” and pick it from your gallery. We check its length, picture and light first. It can build your tour and 3D room, but only tours filmed inside the app get the Verified badge, because that's how we know where and when they were shot." },
];

// Public guide for owners (no login), made to be shared on WhatsApp.
export default function HowToShoot() {
  const share = `How to shoot a home tour on your phone, in about 10 minutes: ${base()}/how-to-shoot`;
  return (
    <div className="wrap page">
      <div className="form-shell stack how-shoot">
        <div>
          <span className="eyebrow">For owners · 2-minute read</span>
          <h1 style={{ margin: "12px 0 8px" }}>How to shoot a tour renters trust</h1>
          <p className="muted" style={{ margin: 0 }}>
            No photographer, no special camera. Your phone and about 10 minutes. Follow these four rules and renters will
            see your home exactly as it is.
          </p>
        </div>

        <ShootGuide practiseHref="/how-to-shoot/practice" />

        <div className="card card-pad stack">
          <h2 style={{ margin: 0 }}>Before you start</h2>
          <ul className="check-list">{CHECKLIST.map((c) => <li key={c}>{c}</li>)}</ul>
        </div>

        <div className="stack">
          <h2 style={{ margin: 0 }}>Four ways to shoot</h2>
          <div className="mode-tips">
            {MODES.map((m) => (
              <div key={m.title} className="card card-pad">
                <h3 style={{ margin: "0 0 6px" }}>{m.title}</h3>
                <ol>{m.tips.map((t) => <li key={t}>{t}</li>)}</ol>
              </div>
            ))}
          </div>
        </div>

        <div className="card card-pad stack practice-cta">
          <h2 style={{ margin: 0 }}>Try it first</h2>
          <p style={{ margin: 0 }}>A 15-second practice with a live pace meter shows if you&apos;re moving slowly and holding the phone right. Nothing is recorded.</p>
          <div className="row">
            <Link href="/how-to-shoot/practice" className="btn btn-primary">Practise for 15 seconds</Link>
            <Link href="/owner/login" className="btn btn-ghost">List my home</Link>
          </div>
        </div>

        <div className="stack">
          <h2 style={{ margin: 0 }}>Questions owners ask</h2>
          {FAQ.map((f) => (
            <details key={f.q} className="card card-pad faq">
              <summary>{f.q}</summary>
              <p>{f.a}</p>
            </details>
          ))}
        </div>

        <a className="btn btn-whatsapp btn-block" href={`https://wa.me/?text=${encodeURIComponent(share)}`} target="_blank" rel="noopener noreferrer">
          Send this guide on WhatsApp
        </a>
      </div>
    </div>
  );
}
