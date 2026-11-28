"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { SlotPicker } from "@/components/SlotPicker";
import { Calendar, Chat } from "@/components/Icons";
import { TENANT_PREFS } from "@/lib/listing";
import { QUICK_QUESTIONS } from "@/lib/chatText";

type Props = {
  listingId: number;
  loggedIn: boolean;
  needsName: boolean;
  whatsappOn: boolean;
  conversationId: number | null;
  activeVisit: { label: string; status: string; awaiting: string } | null;
  visits?: boolean; // Part 30: false on stay-only homes (guests book a stay, not a visit)
  labels?: { book: string; message: string; openChat: string; private: string }; // Part 32: translated on the server
};
const EN = { book: "Book a visit", message: "Message the owner", openChat: "Open your chat", private: "Your phone number stays private." };

// "Book a visit" and "Message the owner" on a listing. Logged-out renters log in first and come straight back here.
export function ContactOwner({ listingId, loggedIn, needsName, whatsappOn, conversationId, activeVisit, visits = true, labels: L = EN }: Props) {
  const router = useRouter();
  const book = useRef<HTMLDialogElement>(null);
  const ask = useRef<HTMLDialogElement>(null);
  const [slot, setSlot] = useState<string | null>(null);
  const [people, setPeople] = useState(1);
  const [mover, setMover] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [name, setName] = useState("");
  const [whatsapp, setWhatsapp] = useState(whatsappOn);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [noSlots, setNoSlots] = useState(false);
  const loginHref = (what: string) => `/login?next=${encodeURIComponent(`/listing/${listingId}?${what}=1`)}`;

  // Coming back from login with ?book=1 or ?ask=1 opens the right sheet.
  useEffect(() => {
    if (!loggedIn) return;
    const q = new URLSearchParams(window.location.search);
    if (q.get("book") === "1" && !activeVisit) book.current?.showModal();
    else if (q.get("ask") === "1") ask.current?.showModal();
    if (q.has("book") || q.has("ask")) window.history.replaceState(null, "", `/listing/${listingId}`);
  }, [loggedIn, listingId, activeVisit]);

  // The fixed Book bar on phones (MobileBookBar) asks for a sheet through window events.
  useEffect(() => {
    const openBook = () => { setError(""); book.current?.showModal(); };
    const openAsk = () => { setError(""); ask.current?.showModal(); };
    window.addEventListener("dwaar:book", openBook);
    window.addEventListener("dwaar:ask", openAsk);
    return () => { window.removeEventListener("dwaar:book", openBook); window.removeEventListener("dwaar:ask", openAsk); };
  }, []);

  async function post(url: string, body: object) {
    setBusy(true);
    setError("");
    try {
      const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error ?? "That didn't work. Please try again.");
      return d as { conversationId: number };
    } catch (e) {
      setError(e instanceof Error && e.message !== "Failed to fetch" ? e.message : "You seem to be offline. Try again when you're connected.");
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function sendBooking(e: React.FormEvent) {
    e.preventDefault();
    if (!slot) return setError("Pick a time for your visit.");
    if (needsName && name.trim().length < 2) return setError("Please add your name so the owner knows who's coming.");
    const d = await post("/api/visits", { listingId, slotStart: slot, people, mover, note, name: needsName ? name : undefined, whatsapp });
    if (d) router.push(`/inbox/${d.conversationId}?booked=1`);
  }

  async function sendQuestion(e: React.FormEvent) {
    e.preventDefault();
    if (!message.trim()) return setError("Type a question, or tap one above.");
    if (needsName && name.trim().length < 2) return setError("Please add your name so the owner knows who's asking.");
    const d = await post("/api/chats", { listingId, body: message, name: needsName ? name : undefined });
    if (d) router.push(`/inbox/${d.conversationId}`);
  }

  const nameField = needsName ? (
    <label className="field">
      <span>Your name</span>
      <input className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={60} placeholder="e.g. Asha Kumar" />
    </label>
  ) : null;

  return (
    <>
      {!visits ? null : activeVisit ? (
        <div className="banner banner-info" style={{ display: "block" }}>
          <b>Your visit: {activeVisit.label}</b>
          <div className="small">
            {activeVisit.status === "confirmed" ? "Confirmed. The address is on your Visits page." : activeVisit.awaiting === "renter" ? "The owner suggested this time. Please reply." : "Waiting for the owner to confirm."}
          </div>
          <Link href="/visits" className="small">Open my visits</Link>
        </div>
      ) : loggedIn ? (
        <button className="btn btn-primary btn-lg btn-block" onClick={() => { setError(""); book.current?.showModal(); }}>
          <Calendar size={20} /> {L.book}
        </button>
      ) : (
        <Link className="btn btn-primary btn-lg btn-block" href={loginHref("book")}><Calendar size={20} /> {L.book}</Link>
      )}
      {conversationId ? (
        <Link className="btn btn-secondary btn-block" href={`/inbox/${conversationId}`}><Chat size={18} /> {L.openChat}</Link>
      ) : loggedIn ? (
        <button className="btn btn-secondary btn-block" onClick={() => { setError(""); ask.current?.showModal(); }}><Chat size={18} /> {L.message}</button>
      ) : (
        <Link className="btn btn-secondary btn-block" href={loginHref("ask")}><Chat size={18} /> {L.message}</Link>
      )}
      <p className="tiny muted" style={{ margin: 0, textAlign: "center" }}>{L.private}</p>

      {visits ? <dialog ref={book} className="filter-sheet" aria-label="Book a visit" onClose={() => setError("")}>
        <form className="stack" onSubmit={sendBooking}>
          <div className="row" style={{ justifyContent: "space-between" }}>
            <h2 style={{ fontSize: "1.2rem", margin: 0 }}>Book a visit</h2>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => book.current?.close()}>Close</button>
          </div>
          <fieldset className="fs">
            <legend>When?</legend>
            <SlotPicker listingId={listingId} value={slot} onChange={setSlot} onNoSlots={() => setNoSlots(true)} />
            {noSlots && !conversationId ? (
              <button type="button" className="btn btn-secondary" onClick={() => { book.current?.close(); setError(""); ask.current?.showModal(); }}>
                Message the owner instead
              </button>
            ) : noSlots && conversationId ? (
              <Link className="btn btn-secondary" href={`/inbox/${conversationId}`}>Open your chat</Link>
            ) : null}
          </fieldset>
          <fieldset className="fs">
            <legend>How many people are coming?</legend>
            <div className="choices">
              {[1, 2, 3, 4, 5, 6].map((n) => <button key={n} type="button" className="choice" aria-pressed={people === n} onClick={() => setPeople(n)}>{n}</button>)}
            </div>
          </fieldset>
          <fieldset className="fs">
            <legend>Who is moving in? <small className="muted">(optional)</small></legend>
            <div className="choices">
              {Object.entries(TENANT_PREFS).map(([k, v]) => <button key={k} type="button" className="choice" aria-pressed={mover === k} onClick={() => setMover(mover === k ? null : k)}>{v}</button>)}
            </div>
          </fieldset>
          <label className="field">
            <span>Note for the owner <small className="muted">(optional)</small></span>
            <input className="input" value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder="e.g. I work nearby and want to move in by 1 Dec" />
          </label>
          {nameField}
          <label className="check">
            <input type="checkbox" checked={whatsapp} onChange={(e) => setWhatsapp(e.target.checked)} />
            <span>Send me the confirmation and reminders on WhatsApp</span>
          </label>
          {error ? <p className="error-text" role="alert" style={{ margin: 0 }}>{error}</p> : null}
          <div className="filter-actions">
            <button className="btn btn-primary btn-block" disabled={busy || !slot}>{busy ? "Sending…" : "Send visit request"}</button>
          </div>
          <p className="tiny muted" style={{ margin: 0 }}>The owner confirms the time, then you&apos;ll see the exact address. Never pay a token amount before you visit.</p>
        </form>
      </dialog> : null}

      <dialog ref={ask} className="filter-sheet" aria-label="Message the owner" onClose={() => setError("")}>
        <form className="stack" onSubmit={sendQuestion}>
          <div className="row" style={{ justifyContent: "space-between" }}>
            <h2 style={{ fontSize: "1.2rem", margin: 0 }}>Message the owner</h2>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => ask.current?.close()}>Close</button>
          </div>
          <div className="choices">
            {QUICK_QUESTIONS.map((q) => <button key={q} type="button" className="choice" aria-pressed={message === q} onClick={() => setMessage(q)}>{q}</button>)}
          </div>
          <label className="field">
            <span>Your message</span>
            <textarea className="input" value={message} maxLength={1000} onChange={(e) => setMessage(e.target.value)} style={{ minHeight: 100 }} />
          </label>
          {nameField}
          {error ? <p className="error-text" role="alert" style={{ margin: 0 }}>{error}</p> : null}
          <div className="filter-actions">
            <button className="btn btn-primary btn-block" disabled={busy}>{busy ? "Sending…" : "Send"}</button>
          </div>
          <p className="tiny muted" style={{ margin: 0 }}>Phone numbers are shared only after a visit is confirmed.</p>
        </form>
      </dialog>
    </>
  );
}
