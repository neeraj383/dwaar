import Link from "next/link";
import { Practice } from "./Practice";

export const metadata = {
  title: "Practise shooting a tour",
  description: "A 15-second practice with a live pace meter. Nothing is recorded or uploaded.",
};

// Public practice run (no login): anyone sent the guide on WhatsApp can try it before listing.
export default async function PracticePage({ searchParams }: { searchParams: Promise<{ simulate?: string }> }) {
  const simulate = (await searchParams).simulate === "1" && process.env.NODE_ENV !== "production";
  return (
    <div className="wrap page">
      <div className="form-shell stack">
        <Link href="/how-to-shoot" className="small">← How to shoot</Link>
        <div>
          <h1 style={{ fontSize: "1.8rem", margin: 0 }}>Practise for 15 seconds</h1>
          <p className="muted" style={{ margin: "6px 0 0" }}>Get a feel for the right pace before you shoot your home.</p>
        </div>
        <Practice simulate={simulate} />
      </div>
    </div>
  );
}
