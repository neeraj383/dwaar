import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { aboutOf, listerQuestions, seekerQuestions } from "@/lib/aboutYouData";
import { safeNext } from "@/lib/safeNext";
import { AboutForm } from "./AboutForm";

export const dynamic = "force-dynamic";
export const metadata = { title: "About you", robots: { index: false } };

// About you (Part 31): a few optional questions so the app can suggest the right homes (or help a lister). Owners see
// the lister questions; anyone can switch with ?as=lister / ?as=seeker.
export default async function AboutYouPage({ searchParams }: { searchParams: Promise<{ as?: string; next?: string }> }) {
  const user = await requireUser("/about-you");
  const sp = await searchParams;
  const side = sp.as === "lister" || (sp.as !== "seeker" && user.role === "owner") ? "lister" : "seeker";
  const about = aboutOf(user.id);
  const done = safeNext(sp.next, side === "lister" ? "/owner" : "/me");
  const questions = side === "lister" ? listerQuestions() : seekerQuestions();
  return (
    <div className="wrap page">
      <div className="form-shell stack">
        <h1 style={{ fontSize: "1.5rem", margin: 0 }}>{side === "lister" ? "About you as a lister" : "About you"}</h1>
        <p className="muted" style={{ margin: 0 }}>
          {side === "lister"
            ? "A few optional questions so we can help you let or sell faster."
            : "A few optional questions so we can pick homes that fit you."}{" "}
          Every question is optional. Your answers are private: we never show them to owners, renters or anyone else.
          They&apos;re in your <a href="/api/me/export">data download</a>, and deleting your account erases them.
        </p>
        <p className="small" style={{ margin: 0 }}>
          {side === "lister" ? <Link href="/about-you?as=seeker">Looking for a home too? Answer those questions</Link> : <Link href="/about-you?as=lister">Listing a home? Answer the lister questions</Link>}
        </p>
        <AboutForm key={side} side={side} questions={questions} initial={JSON.parse(JSON.stringify(about[side]))} done={done} />
      </div>
    </div>
  );
}
