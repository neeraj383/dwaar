import Link from "next/link";
import { showcaseRooms } from "@/lib/tours";
import { ShowcaseRoom } from "./ShowcaseRoom";
import "./showcase.css";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "3D home tours",
  description: "What a Moovin 3D room looks like: filmed by the owner on a phone, built into a 3D model you can step through. Try the sample rooms.",
};

const STEPS = [
  { n: 1, t: "Film each room twice", d: "The owner walks along the walls with their phone: once at waist height, once at chest height. The app keeps them level and steady." },
  { n: 2, t: "We build the room", d: "Our builder finds where every frame was taken and trains a 3D model of the room (Gaussian splats), in about 15 minutes per room." },
  { n: 3, t: "Step through it", d: "Open the room and stand where the owner filmed. Drag to look around, tap a ring on the floor to step forward, or use the mini-map." },
];

// The public 3D showcase (Part 33): how Moovin's 3D rooms work and how they're shot, plus the sample rooms our team
// put in the showcase (scene_3d.showcase). The viewer downloads only when a room is opened.
export default function ThreeDPage() {
  const rooms = showcaseRooms();
  return (
    <div className="wrap page stack s3-page">
      <section className="s3-hero">
        <span className="eyebrow">New · 3D home tours</span>
        <h1>Walk through a home in 3D, before you visit.</h1>
        <p className="muted">Owners film a room on their own phone; we turn it into a 3D model you can step through, like Street View indoors. Here are sample rooms built from real phone footage.</p>
      </section>

      <section aria-labelledby="s3-samples" className="stack">
        <h2 id="s3-samples">Sample rooms</h2>
        {rooms.length ? (
          <div className="s3-grid">{rooms.map((r) => <ShowcaseRoom key={r.sceneId} room={r} />)}</div>
        ) : (
          <div className="card empty"><h3>Sample rooms are on their way</h3><p className="muted">Our team adds finished 3D rooms here.</p></div>
        )}
        <p className="small muted" style={{ margin: 0 }}>Works best on Wi-Fi: each room is a few megabytes. The sample rooms were filmed on an ordinary phone, so some corners are soft; sharper footage gives sharper rooms.</p>
      </section>

      <section aria-labelledby="s3-how" className="stack">
        <h2 id="s3-how">How a 3D room is made</h2>
        <ol className="how">
          {STEPS.map((s) => <li key={s.n}><span className="how-num">{s.n}</span><h3>{s.t}</h3><p>{s.d}</p></li>)}
        </ol>
      </section>

      <section className="owner-band">
        <div>
          <span className="eyebrow">For owners</span>
          <h2>Give renters a 3D walk through your home.</h2>
          <p>Choose “3D walkthrough” when you shoot your tour. The app guides each pass and tells you when a take is good.</p>
        </div>
        <div className="row">
          <Link href="/how-to-shoot" className="btn btn-primary btn-lg">How to shoot</Link>
          <Link href="/owner/login" className="btn btn-secondary btn-lg">List your home</Link>
        </div>
      </section>
    </div>
  );
}
