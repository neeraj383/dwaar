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
  msgs?: Record<string, string>; // Part 33: the sheets' words in the visitor's language (vis.* keys), from the server
};
const EN = { book: "Book a visit", message: "Message the owner", openChat: "Open your chat", private: "Your phone number stays private." };

// "Book a visit" and "Message the owner" on a listing. Logged-out renters log in first and come straight back here.
export function ContactOwner({ listingId, loggedIn, needsName, whatsappOn, conversationId, activeVisit, visits = true, labels: L = EN, msgs = {} }: Props) {
  const m = (k: string, fallback: string) => msgs[k] ?? fallback;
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
      if (!r.ok) throw new Error(d.error ?? m("vis.failed", "That didn't work. Please try again."));
      return d as { conversationId: number };
    } catch (e) {
      setError(e instanceof Error && e.message !== "Failed to fetch" ? e.message : m("vis.offline", "You seem to be offline. Try again when you're connected."));
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function sendBooking(e: React.FormEvent) {
    e.preventDefault();
    if (!slot) return setError(m("vis.pickTime", "Pick a time for your visit."));
    if (needsName && name.trim().length < 2) return setError(m("vis.needName", "Please add your name so the owner knows who's coming."));
    const d = await post("/api/visits", { listingId, slotStart: slot, people, mover, note, name: needsName ? name : undefined, whatsapp });
    if (d) router.push(`/inbox/${d.conversationId}?booked=1`);
  }

  async function sendQuestion(e: React.FormEvent) {
    e.preventDefault();
    if (!message.trim()) return setError(m("vis.typeQ", "Type a question, or tap one above."));
    if (needsName && name.trim().length < 2) return setError(m("vis.needNameAsk", "Please add your name so the owner knows who's asking."));
    const d = await post("/api/chats", { listingId, body: message, name: needsName ? name : undefined });
    if (d) router.push(`/inbox/${d.conversationId}`);
  }

  const nameField = needsName ? (
    <label className="field">
      <span>{m("vis.name", "Your name")}</span>
      <input className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={60} placeholder="e.g. Asha Kumar" />
    </label>
  ) : null;

  return (
    <>
      {!visits ? null : activeVisit ? (
        <div className="banner banner-info" style={{ display: "block" }}>
          <b>{m("vis.visit", "Your visit: {when}").replace("{when}", activeVisit.label)}</b>
          <div className="small">
            {activeVisit.status === "confirmed" ? m("vis.confirmed", "Confirmed. The address is on your Visits page.") : activeVisit.awaiting === "renter" ? m("vis.suggested", "The owner suggested this time. Please reply.") : m("vis.waiting", "Waiting for the owner to confirm.")}
          </div>
          <Link href="/visits" className="small">{m("vis.openVisits", "Open my visits")}</Link>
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

      {visits ? <dialog ref={book} className="filter-sheet" aria-label={L.book} onClose={() => setError("")}>
        <form className="stack" onSubmit={sendBooking}>
          <div className="row" style={{ justifyContent: "space-between" }}>
            <h2 style={{ fontSize: "1.2rem", margin: 0 }}>{L.book}</h2>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => book.current?.close()}>{m("vis.close", "Close")}</button>
          </div>
          <fieldset className="fs">
            <legend>{m("vis.when", "When?")}</legend>
            <SlotPicker listingId={listingId} value={slot} onChange={setSlot} onNoSlots={() => setNoSlots(true)} loadingLabel={m("vis.loading", "Loading open times…")} />
            {noSlots && !conversationId ? (
              <button type="button" className="btn btn-secondary" onClick={() => { book.current?.close(); setError(""); ask.current?.showModal(); }}>
                {m("vis.instead", "Message the owner instead")}
              </button>
            ) : noSlots && conversationId ? (
              <Link className="btn btn-secondary" href={`/inbox/${conversationId}`}>{L.openChat}</Link>
            ) : null}
          </fieldset>
          <fieldset className="fs">
            <legend>{m("vis.people", "How many people are coming?")}</legend>
            <div className="choices">
              {[1, 2, 3, 4, 5, 6].map((n) => <button key={n} type="button" className="choice" aria-pressed={people === n} onClick={() => setPeople(n)}>{n}</button>)}
            </div>
          </fieldset>
          <fieldset className="fs">
            <legend>{m("vis.who", "Who is moving in?")} <small className="muted">{m("vis.optional", "(optional)")}</small></legend>
            <div className="choices">
              {Object.entries(TENANT_PREFS).map(([k, v]) => <button key={k} type="button" className="choice" aria-pressed={mover === k} onClick={() => setMover(mover === k ? null : k)}>{m(`pref.${k}`, v)}</button>)}
            </div>
          </fieldset>
          <label className="field">
            <span>{m("vis.note", "Note for the owner")} <small className="muted">{m("vis.optional", "(optional)")}</small></span>
            <input className="input" value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder={m("vis.notePh", "e.g. I work nearby and want to move in by 1 Dec")} />
          </label>
          {nameField}
          <label className="check">
            <input type="checkbox" checked={whatsapp} onChange={(e) => setWhatsapp(e.target.checked)} />
            <span>{m("vis.whatsapp", "Send me the confirmation and reminders on WhatsApp")}</span>
          </label>
          {error ? <p className="error-text" role="alert" style={{ margin: 0 }}>{error}</p> : null}
          <div className="filter-actions">
            <button className="btn btn-primary btn-block" disabled={busy || !slot}>{busy ? m("vis.sending", "Sending…") : m("vis.send", "Send visit request")}</button>
          </div>
          <p className="tiny muted" style={{ margin: 0 }}>{m("vis.footer", "The owner confirms the time, then you'll see the exact address. Never pay a token amount before you visit.")}</p>
        </form>
      </dialog> : null}

      <dialog ref={ask} className="filter-sheet" aria-label={L.message} onClose={() => setError("")}>
        <form className="stack" onSubmit={sendQuestion}>
          <div className="row" style={{ justifyContent: "space-between" }}>
            <h2 style={{ fontSize: "1.2rem", margin: 0 }}>{L.message}</h2>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => ask.current?.close()}>{m("vis.close", "Close")}</button>
          </div>
          <div className="choices">
            {QUICK_QUESTIONS.map((q0, i) => { const q = m(`q.${i}`, q0); return <button key={q0} type="button" className="choice" aria-pressed={message === q} onClick={() => setMessage(q)}>{q}</button>; })}
          </div>
          <label className="field">
            <span>{m("vis.yourMsg", "Your message")}</span>
            <textarea className="input" value={message} maxLength={1000} onChange={(e) => setMessage(e.target.value)} style={{ minHeight: 100 }} />
          </label>
          {nameField}
          {error ? <p className="error-text" role="alert" style={{ margin: 0 }}>{error}</p> : null}
          <div className="filter-actions">
            <button className="btn btn-primary btn-block" disabled={busy}>{busy ? m("vis.sending", "Sending…") : m("vis.sendMsg", "Send")}</button>
          </div>
          <p className="tiny muted" style={{ margin: 0 }}>{m("vis.shared", "Phone numbers are shared only after a visit is confirmed.")}</p>
        </form>
      </dialog>
    </>
  );
}
