"use client";
import { useRef, useState } from "react";
import { BUDGETS, MOVE_IN, WHO, type MoveIn, type SearchPrefs } from "@/lib/onboarding";
import { PushToggle } from "@/components/PushToggle";

type Area = { slug: string; name: string };
const STEPS = ["Where", "Budget", "When"] as const;
const label = (n: number) => (n >= 100_000 ? `₹${n / 100_000} L` : `₹${n / 1000}k`);

// Three short questions, one per screen, with Back, Next and Skip. Nothing is required.
export function WelcomeFlow({ name, popular, all, initial, whatsapp, skipTo }: {
  name: string; popular: Area[]; all: Area[]; initial: SearchPrefs | null; whatsapp: boolean; skipTo: string;
}) {
  const [step, setStep] = useState(0);
  const [p, setP] = useState<SearchPrefs>(initial ?? { locality: null, max: null, bhk: [], moveIn: null, tenant: null });
  const [wa, setWa] = useState(whatsapp);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const headRef = useRef<HTMLHeadingElement>(null);
  const extra = p.locality && !popular.some((a) => a.slug === p.locality) ? all.find((a) => a.slug === p.locality) : null;

  function go(n: number) {
    setStep(n);
    // Screen readers and keyboards land on the new question.
    requestAnimationFrame(() => { headRef.current?.focus(); });
  }

  async function send(body: object) {
    setBusy(true);
    setMsg("");
    try {
      const r = await fetch("/api/me/welcome", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.error ?? "Couldn't save. Please try again.");
      window.location.href = "skip" in body ? skipTo : data.url;
    } catch (e) {
      setBusy(false);
      setMsg(e instanceof Error && e.message !== "Failed to fetch" ? e.message : "You seem to be offline. Try again.");
    }
  }

  const toggleBhk = (b: number) => setP((q) => ({ ...q, bhk: q.bhk.includes(b) ? q.bhk.filter((x) => x !== b) : [...q.bhk, b] }));

  return (
    <div className="welcome card">
      <div className="welcome-top">
        <ol className="welcome-progress" aria-label="Progress">
          {STEPS.map((s, i) => (
            <li key={s} className={i < step ? "done" : i === step ? "now" : ""} aria-current={i === step ? "step" : undefined}>
              <span aria-hidden="true" /> {s}
            </li>
          ))}
        </ol>
        <button type="button" className="link-btn small" onClick={() => send({ skip: true })} disabled={busy}>Skip for now</button>
      </div>

      <div className="welcome-body" key={step}>
        {step === 0 ? (
          <>
            <p className="eyebrow">Welcome{name ? `, ${name}` : ""}</p>
            <h1 ref={headRef} tabIndex={-1}>Where would you like to live?</h1>
            <p className="muted">Pick an area. You can search anywhere later.</p>
            <div className="choices" role="group" aria-label="Area">
              <button type="button" className="choice" aria-pressed={!p.locality} onClick={() => setP((q) => ({ ...q, locality: null }))}>Anywhere in Bengaluru</button>
              {popular.map((a) => (
                <button key={a.slug} type="button" className="choice" aria-pressed={p.locality === a.slug} onClick={() => setP((q) => ({ ...q, locality: a.slug }))}>{a.name}</button>
              ))}
              {extra ? <button type="button" className="choice" aria-pressed="true">{extra.name}</button> : null}
            </div>
            <label className="field" style={{ marginTop: 14 }}>
              <span className="small muted">Or choose another area</span>
              <select className="select" value={p.locality ?? ""} onChange={(e) => { const v = e.target.value || null; setP((q) => ({ ...q, locality: v })); }}>
                <option value="">Any area</option>
                {all.map((a) => <option key={a.slug} value={a.slug}>{a.name}</option>)}
              </select>
            </label>
          </>
        ) : step === 1 ? (
          <>
            <h1 ref={headRef} tabIndex={-1}>Your budget and size</h1>
            <p className="muted">Monthly total: rent plus maintenance.</p>
            <div className="choices" role="group" aria-label="Budget">
              {BUDGETS.map((b) => (
                <button key={b} type="button" className="choice" aria-pressed={p.max === b} onClick={() => setP((q) => ({ ...q, max: b }))}>Up to {label(b)}</button>
              ))}
              <button type="button" className="choice" aria-pressed={p.max === null} onClick={() => setP((q) => ({ ...q, max: null }))}>Any budget</button>
            </div>
            <h2 className="welcome-sub">Bedrooms</h2>
            <div className="choices" role="group" aria-label="Bedrooms">
              {[1, 2, 3, 4].map((b) => (
                <button key={b} type="button" className="choice" aria-pressed={p.bhk.includes(b)} onClick={() => toggleBhk(b)}>{b === 4 ? "4+ BHK" : `${b} BHK`}</button>
              ))}
            </div>
          </>
        ) : (
          <>
            <h1 ref={headRef} tabIndex={-1}>When are you moving?</h1>
            <div className="choices" role="group" aria-label="Moving in">
              {(Object.keys(MOVE_IN) as MoveIn[]).map((m) => (
                <button key={m} type="button" className="choice" aria-pressed={p.moveIn === m} onClick={() => setP((q) => ({ ...q, moveIn: q.moveIn === m ? null : m }))}>{MOVE_IN[m]}</button>
              ))}
            </div>
            <h2 className="welcome-sub">Who's moving in?</h2>
            <div className="choices" role="group" aria-label="Who's moving in">
              {Object.entries(WHO).map(([k, v]) => (
                <button key={k} type="button" className="choice" aria-pressed={p.tenant === k} onClick={() => setP((q) => ({ ...q, tenant: q.tenant === k ? null : k }))}>{v}</button>
              ))}
            </div>
            <h2 className="welcome-sub">Hear back fast</h2>
            <div className="stack" style={{ gap: 10 }}>
              <PushToggle compact />
              <label className="check">
                <input type="checkbox" checked={wa} onChange={(e) => setWa(e.target.checked)} />
                <span>Send visit confirmations and reminders on WhatsApp</span>
              </label>
            </div>
          </>
        )}
      </div>

      {msg ? <p className="small" role="alert" style={{ color: "var(--danger)", margin: "0 0 8px" }}>{msg}</p> : null}
      <div className="welcome-foot">
        {step > 0 ? <button type="button" className="btn btn-ghost" onClick={() => go(step - 1)} disabled={busy}>Back</button> : <span />}
        {step < STEPS.length - 1 ? (
          <button type="button" className="btn btn-primary" onClick={() => go(step + 1)}>Next</button>
        ) : (
          <button type="button" className="btn btn-primary" onClick={() => send({ prefs: p, whatsapp: wa })} disabled={busy}>
            {busy ? "Finding homes…" : "Show my homes"}
          </button>
        )}
      </div>
    </div>
  );
}
