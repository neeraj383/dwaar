"use client";
import Link from "next/link";
import { useState } from "react";
import { rupees } from "@/lib/money";
import { celebrate } from "@/lib/client/celebrate";

type Home = { id: number; title: string; locality: string; monthly: number; cover: string | null };
type Planned = { id: number; title: string; locality: string; slotStart: string; label: string; travelMinutes: number };
type Skipped = { id: number; title: string; why: string };
type Result = { id: number; ok: boolean; error?: string; conversationId?: number };

// Pick homes → pick a day → see the plan → send all the requests (Part 28).
export function PlanDay({ homes, days, initial, needsName }: { homes: Home[]; days: { date: string; label: string }[]; initial: number[]; needsName: boolean }) {
  const [picked, setPicked] = useState<number[]>(initial);
  const [date, setDate] = useState(days[0]?.date ?? "");
  const [plan, setPlan] = useState<{ planned: Planned[]; skipped: Skipped[] } | null>(null);
  const [results, setResults] = useState<Result[] | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  const toggle = (id: number) => {
    setPlan(null);
    setResults(null);
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length >= 4 ? p : [...p, id]));
  };

  async function post(body: object) {
    setBusy(true);
    setMsg("");
    try {
      const r = await fetch("/api/visits/plan", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.error ?? "That didn't work. Please try again.");
      return data;
    } catch (e) {
      setMsg(e instanceof Error && e.message !== "Failed to fetch" ? e.message : "You seem to be offline. Try again.");
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function makePlan() {
    const data = await post({ listingIds: picked, date });
    if (data) setPlan({ planned: data.planned, skipped: data.skipped });
  }

  async function send(e: React.MouseEvent<HTMLButtonElement>) {
    if (!plan) return;
    const btn = e.currentTarget;
    const data = await post({ send: plan.planned.map((p) => ({ id: p.id, slotStart: p.slotStart })), name: needsName ? name : undefined });
    if (data) {
      setResults(data.results);
      if ((data.results as Result[]).some((r) => r.ok)) celebrate(btn);
    }
  }

  const title = (id: number) => homes.find((h) => h.id === id)?.title ?? `Home ${id}`;

  return (
    <div className="stack">
      <fieldset className="card card-pad stack" style={{ margin: 0 }}>
        <legend className="sr-only">Homes to visit</legend>
        <b>1. Homes to visit <span className="tiny muted">({picked.length} of up to 4)</span></b>
        <ul className="plan-homes">
          {homes.map((h) => (
            <li key={h.id}>
              <label className="check">
                <input type="checkbox" checked={picked.includes(h.id)} disabled={!picked.includes(h.id) && picked.length >= 4} onChange={() => toggle(h.id)} />
                <span><b>{h.title}</b> <span className="small muted">· {h.locality} · {rupees(h.monthly)}/month</span></span>
              </label>
            </li>
          ))}
        </ul>
      </fieldset>

      <fieldset className="card card-pad stack" style={{ margin: 0 }}>
        <legend className="sr-only">Day</legend>
        <b>2. Which day?</b>
        <div className="choices" role="group" aria-label="Day">
          {days.map((d) => (
            <button key={d.date} type="button" className="choice" aria-pressed={date === d.date} onClick={() => { setDate(d.date); setPlan(null); setResults(null); }}>{d.label}</button>
          ))}
        </div>
      </fieldset>

      {!plan ? (
        <button type="button" className="btn btn-primary btn-lg" disabled={busy || picked.length < 2} onClick={makePlan}>
          {busy ? "Planning…" : picked.length < 2 ? "Pick at least 2 homes" : `Plan my day (${picked.length} homes)`}
        </button>
      ) : (
        <section className="card card-pad stack" aria-labelledby="plan-h">
          <h2 id="plan-h" style={{ fontSize: "1.1rem", margin: 0 }}>3. Your day</h2>
          {plan.planned.length ? (
            <ol className="plan-steps">
              {plan.planned.map((p, i) => {
                const r = results?.find((x) => x.id === p.id);
                return (
                  <li key={p.id}>
                    {i > 0 ? <span className="plan-travel tiny muted">~{p.travelMinutes} min travel</span> : null}
                    <span className="plan-time">{p.label}</span>
                    <span><b>{p.title}</b> <span className="small muted">· {p.locality}</span></span>
                    {r ? (r.ok
                      ? <Link href={`/inbox/${r.conversationId}`} className="small">Request sent (open chat)</Link>
                      : <span className="small" style={{ color: "var(--danger)" }}>{r.error}</span>) : null}
                  </li>
                );
              })}
            </ol>
          ) : <p className="muted" style={{ margin: 0 }}>None of these homes have visit times left that day. Try another day.</p>}
          {plan.skipped.length ? (
            <ul className="small muted" style={{ margin: 0, paddingLeft: 18 }}>
              {plan.skipped.map((s) => <li key={s.id}>Not included: {title(s.id)}. {s.why}.</li>)}
            </ul>
          ) : null}
          {!results && plan.planned.length ? (
            <>
              {needsName ? (
                <label className="field">
                  <span>Your name (owners see it)</span>
                  <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Asha Kumar" />
                </label>
              ) : null}
              <p className="tiny muted" style={{ margin: 0 }}>Each owner gets a visit request and confirms or suggests another time. Your number stays hidden.</p>
              <div className="row">
                <button type="button" className="btn btn-ghost" onClick={() => setPlan(null)} disabled={busy}>Change</button>
                <button type="button" className="btn btn-primary" style={{ flex: 1 }} onClick={send} disabled={busy || (needsName && name.trim().length < 2)}>
                  {busy ? "Sending…" : `Send ${plan.planned.length} visit request${plan.planned.length > 1 ? "s" : ""}`}
                </button>
              </div>
            </>
          ) : null}
          {results ? <Link href="/visits" className="btn btn-secondary">See my visits</Link> : null}
        </section>
      )}
      {msg ? <p className="small" role="alert" style={{ color: "var(--danger)", margin: 0 }}>{msg}</p> : null}
    </div>
  );
}
