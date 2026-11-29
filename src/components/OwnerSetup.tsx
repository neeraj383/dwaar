import Link from "next/link";
import { ownerSetup } from "@/lib/onboardingData";
import { Check } from "./Icons";
import "./owner-setup.css";

// "Get your home live" (Part 25): the owner's steps from sign-up to a live home, worked out from what they've done.
// The next step is open and highlighted; done steps are ticked. Gone once everything is done.
export function OwnerSetup({ userId }: { userId: number }) {
  const { steps, done } = ownerSetup(userId);
  if (done === steps.length) return null;
  const next = steps.find((s) => !s.done)!;
  const pct = Math.round((done / steps.length) * 100);
  return (
    <section className="card owner-setup" aria-labelledby="setup-h">
      <div className="owner-setup-head">
        <div>
          <h2 id="setup-h">Get your home live</h2>
          <p className="small muted">{done} of {steps.length} done · next: {next.label.toLowerCase()}</p>
        </div>
        <div className="setup-ring" style={{ ["--pct" as string]: `${pct}%` }} role="img" aria-label={`${pct}% done`}>
          <span>{pct}%</span>
        </div>
      </div>
      <ol className="setup-steps">
        {steps.map((s) => (
          <li key={s.key} className={s.done ? "done" : s === next ? "next" : ""}>
            <span className="setup-dot" aria-hidden="true">{s.done ? <Check size={14} /> : null}</span>
            <div>
              {s.done ? <b>{s.label}</b> : <Link href={s.href}><b>{s.label}</b></Link>}
              {s.done ? <span className="sr-only"> (done)</span> : <span className="tiny muted">{s.hint}</span>}
            </div>
            {s === next ? <Link href={s.href} className="btn btn-primary btn-sm">Start</Link> : null}
          </li>
        ))}
      </ol>
    </section>
  );
}
