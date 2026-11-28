"use client";
import Link from "next/link";
import { useState } from "react";
import type { AboutAnswers, Question } from "@/lib/aboutYou";

type Props = { side: "seeker" | "lister"; questions: Question[]; initial: AboutAnswers; done: string };

// The about-you questions (Part 31): every one optional, each with why we ask. Saved together with "Save".
export function AboutForm({ side, questions, initial, done }: Props) {
  const [a, setA] = useState<AboutAnswers>(initial);
  const [state, setState] = useState<"" | "saving" | "saved" | "cleared">("");
  const [error, setError] = useState("");

  function pick(q: Question, value: string) {
    setState("");
    setA((cur) => {
      const next = { ...cur };
      if (q.multi) {
        const list = Array.isArray(cur[q.key]) ? (cur[q.key] as string[]) : [];
        const l = list.includes(value) ? list.filter((x) => x !== value) : [...list, value];
        if (l.length) next[q.key] = l; else delete next[q.key];
      } else if (cur[q.key] === value) delete next[q.key];
      else next[q.key] = value;
      return next;
    });
  }

  async function send(body: object, after: "saved" | "cleared") {
    setState("saving");
    setError("");
    try {
      const r = await fetch("/api/me/about", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error ?? "That didn't save. Please try again.");
      if (after === "cleared") setA({});
      setState(after);
    } catch (e) {
      setState("");
      setError(e instanceof Error && e.message !== "Failed to fetch" ? e.message : "You seem to be offline. Try again.");
    }
  }

  const on = (q: Question, v: string) => (Array.isArray(a[q.key]) ? (a[q.key] as string[]).includes(v) : a[q.key] === v);

  return (
    <div className="stack">
      {questions.map((q) => (
        <fieldset key={q.key} className="card card-pad about-q">
          <legend className="sr-only">{q.label}</legend>
          <div aria-hidden="true"><b>{q.label}</b>{q.multi ? <span className="small muted"> (pick any)</span> : null}</div>
          <p className="tiny muted" style={{ margin: "2px 0 10px" }}>Why we ask: {q.why}</p>
          {q.choices.length > 8 ? (
            <select className="select" aria-label={q.label} value={typeof a[q.key] === "string" ? (a[q.key] as string) : ""} onChange={(e) => (e.target.value ? pick(q, e.target.value) : setA((cur) => { const n = { ...cur }; delete n[q.key]; return n; }))}>
              <option value="">Prefer not to say</option>
              {q.choices.map((ch) => <option key={ch.value} value={ch.value}>{ch.label}</option>)}
            </select>
          ) : (
            <div className="choices">
              {q.choices.map((ch) => <button key={ch.value} type="button" className="choice" aria-pressed={on(q, ch.value)} onClick={() => pick(q, ch.value)}>{ch.label}</button>)}
            </div>
          )}
        </fieldset>
      ))}
      {error ? <p role="alert" className="small" style={{ color: "var(--danger)", margin: 0 }}>{error}</p> : null}
      <div className="row" style={{ justifyContent: "space-between" }}>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => send({ clear: true }, "cleared")} disabled={state === "saving"}>Clear all my answers</button>
        <div className="row">
          <Link href={done} className="btn btn-ghost">Skip</Link>
          <button type="button" className="btn btn-primary" onClick={() => send({ side, answers: a }, "saved")} disabled={state === "saving"}>{state === "saving" ? "Saving…" : "Save"}</button>
        </div>
      </div>
      <p role="status" className="small" style={{ margin: 0 }}>
        {state === "saved" ? <>Saved. <Link href={done}>Continue</Link></> : state === "cleared" ? "All your answers are cleared." : ""}
      </p>
    </div>
  );
}
