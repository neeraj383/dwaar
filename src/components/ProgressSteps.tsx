import { Check } from "./Icons";

// A small step tracker for owners: Details → Tour → Review → Live. Done steps get a tick; the first
// unfinished step is "current". Purely visual; the real rules live in listingStatus.ts.
type Step = { label: string; done: boolean; note?: string };

export function ProgressSteps({ steps }: { steps: Step[] }) {
  const current = steps.findIndex((s) => !s.done);
  const doneCount = steps.filter((s) => s.done).length;
  return (
    <ol className="progress-steps" aria-label={`Progress: ${doneCount} of ${steps.length} steps done`}>
      {steps.map((s, i) => (
        <li key={s.label} className={s.done ? "done" : i === current ? "current" : ""} aria-current={i === current ? "step" : undefined}>
          <span className="ps-dot" aria-hidden="true">{s.done ? <Check size={14} /> : i + 1}</span>
          <span className="ps-label">{s.label}{s.note ? <small>{s.note}</small> : null}</span>
        </li>
      ))}
    </ol>
  );
}
