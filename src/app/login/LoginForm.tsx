"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

// fixedIntent (Part 29): each front door already knows who you are, so the choice is hidden; title and lead are its words.
// msgs (Part 33): the form's words in the visitor's language (login.* keys), from the server.
type Props = { next: string; intent: "renter" | "owner"; devMode: boolean; fixedIntent?: boolean; title?: string; lead?: string; msgs?: Record<string, string> };

// Two steps on one card: 1) mobile number and consent, 2) the 6-digit code.
export function LoginForm({ next, intent: initialIntent, devMode, fixedIntent = false, title = "Log in or sign up", lead = "One code to your mobile. No password to remember.", msgs = {} }: Props) {
  const m = (k: string, fallback: string) => msgs[k] ?? fallback;
  const [step, setStep] = useState<"phone" | "code">("phone");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [intent, setIntent] = useState(initialIntent);
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [devCode, setDevCode] = useState("");
  const [resendIn, setResendIn] = useState(0);
  const codeRef = useRef<HTMLInputElement>(null);

  // Count down the "send a new code" timer.
  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  useEffect(() => {
    if (step === "code") codeRef.current?.focus();
  }, [step]);

  async function post(url: string, body: object) {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({ error: m("login.errNet", "Network problem. Please try again.") }));
    if (!res.ok) throw new Error(data.error || m("login.errGeneric", "Something went wrong. Please try again."));
    return data;
  }

  async function sendCode(e?: React.FormEvent) {
    e?.preventDefault();
    setError("");
    const digits = phone.replace(/\D/g, "").replace(/^(91|0)(?=\d{10}$)/, "");
    if (!/^[6-9]\d{9}$/.test(digits)) {
      setError(m("login.errPhone", "Enter a 10-digit mobile number that starts with 6, 7, 8 or 9."));
      return;
    }
    if (!consent) {
      setError(m("login.errConsent", "Please accept the Terms and Privacy Notice to continue."));
      return;
    }
    setBusy(true);
    try {
      const data = await post("/api/auth/otp/request", { phone: digits });
      setDevCode(data.devCode || "");
      setResendIn(data.resendInSeconds || 30);
      setCode("");
      setStep("code");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!/^\d{6}$/.test(code)) {
      setError(m("login.errCode", "The code has 6 digits. Please check the SMS."));
      return;
    }
    setBusy(true);
    try {
      const data = await post("/api/auth/otp/verify", { phone, code, consent, intent });
      // New people finish their profile first, then go where they were heading.
      const dest = data.isNew || !data.user.name ? `/account?welcome=1&next=${encodeURIComponent(next)}` : next;
      window.location.href = dest;
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="card card-pad stack">
      {step === "phone" ? (
        <form onSubmit={sendCode} className="stack" noValidate>
          <div>
            <h1 style={{ fontSize: "1.6rem" }}>{title}</h1>
            <p className="muted">{lead}</p>
          </div>

          {fixedIntent ? null : <fieldset className="segmented" style={{ border: 0, padding: 0, margin: 0 }}>
            <legend className="sr-only">What brings you here?</legend>
            <label>
              <input type="radio" name="intent" checked={intent === "renter"} onChange={() => setIntent("renter")} />
              <b>Looking for a home</b>
              <small>Tour, shortlist, visit</small>
            </label>
            <label>
              <input type="radio" name="intent" checked={intent === "owner"} onChange={() => setIntent("owner")} />
              <b>Renting out my home</b>
              <small>List and shoot a tour</small>
            </label>
          </fieldset>}

          <label className="field">
            <span>{m("login.mobile", "Mobile number")}</span>
            <div className="input-prefix">
              <b>+91</b>
              <input
                className="input"
                type="tel"
                inputMode="numeric"
                autoComplete="tel-national"
                placeholder="98450 12345"
                maxLength={14}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                aria-describedby="phone-help"
              />
            </div>
            <div id="phone-help" className="help">{m("login.smsNote", "We'll send a 6-digit code by SMS. Your number stays hidden from owners.")}</div>
          </label>

          <label className="check">
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            <span>
              {m("login.agree1", "I agree to the")} <Link href="/terms" target="_blank">{m("login.terms", "Terms")}</Link> {m("login.agree2", "and the")}{" "}
              <Link href="/privacy" target="_blank">{m("login.privacy", "Privacy Notice")}</Link>{m("login.stop", ".")} {m("login.consentTail", "My number is used to log me in and to connect me with owners or renters on this app.")}
            </span>
          </label>

          {error ? <p className="error-text" role="alert">{error}</p> : null}
          <button className="btn btn-primary btn-lg btn-block" disabled={busy}>
            {busy ? m("login.sending", "Sending…") : m("login.send", "Send code")}
          </button>
        </form>
      ) : (
        <form onSubmit={verify} className="stack" noValidate>
          <div>
            <h1 style={{ fontSize: "1.6rem" }}>{m("login.enter", "Enter the code")}</h1>
            <p className="muted">
              {m("login.sentTo", "Sent to {phone}.").replace("{phone}", `+91 ${phone.replace(/\D/g, "").slice(-10)}`)}{" "}
              <button type="button" className="linklike" onClick={() => { setStep("phone"); setError(""); }}>
                {m("login.change", "Change number")}
              </button>
            </p>
          </div>

          {devMode && devCode ? (
            <div className="banner banner-dev" role="status">
              {m("login.test", "Test mode: no SMS is sent. Your code is")} <b>{devCode}</b>
            </div>
          ) : null}

          <label className="field">
            <span className="sr-only">{m("login.code", "6-digit code")}</span>
            <input
              ref={codeRef}
              className="input otp-input"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              placeholder="••••••"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
            />
          </label>

          {error ? <p className="error-text" role="alert">{error}</p> : null}
          <button className="btn btn-primary btn-lg btn-block" disabled={busy}>
            {busy ? m("login.checking", "Checking…") : m("login.verify", "Verify and continue")}
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-block"
            disabled={busy || resendIn > 0}
            onClick={() => sendCode()}
          >
            {resendIn > 0 ? m("login.resendIn", "Send a new code in {s}s").replace("{s}", String(resendIn)) : m("login.resend", "Send a new code")}
          </button>
        </form>
      )}
    </div>
  );
}
