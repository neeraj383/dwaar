"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ChatHeader, ChatMessage } from "@/lib/chat";
import type { VisitCardData } from "@/lib/visits";
import { VisitCard } from "@/components/VisitCard";
import { QUICK_QUESTIONS } from "@/lib/chatText";

type Props = { id: number; header: ChatHeader; messages: ChatMessage[]; visit: VisitCardData | null };

const POLL_MS = 5000;
const time = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" });

// One chat: the visit card on top, messages, and a box to reply. Checks for new messages every 5 seconds.
export function ChatThread({ id, header: h0, messages: m0, visit: v0 }: Props) {
  const [header, setHeader] = useState(h0);
  const [messages, setMessages] = useState(m0);
  const [visit, setVisit] = useState(v0);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [hint, setHint] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const lastId = useRef(m0.at(-1)?.id ?? 0);

  // Fetches new messages (and the latest visit state). `all` reloads read ticks too.
  const refresh = useCallback(async (all = false) => {
    try {
      const r = await fetch(`/api/chats/${id}?after=${all ? 0 : lastId.current}`, { cache: "no-store" });
      if (!r.ok) return;
      const d = (await r.json()) as { header: ChatHeader; messages: ChatMessage[]; visit: VisitCardData | null };
      setHeader(d.header);
      setVisit(d.visit);
      if (all) setMessages(d.messages);
      else if (d.messages.length) setMessages((m) => [...m, ...d.messages.filter((x) => !m.some((y) => y.id === x.id))]);
      const newest = d.messages.at(-1)?.id;
      if (newest) lastId.current = Math.max(lastId.current, newest);
      if (d.messages.some((m) => !m.mine)) window.dispatchEvent(new Event("inbox-changed"));
    } catch {
      /* offline: try again on the next tick */
    }
  }, [id]);

  useEffect(() => {
    // Read ticks on my messages change without new messages, so reload everything every few polls.
    let n = 0;
    const t = setInterval(() => {
      if (document.visibilityState === "visible") refresh(++n % 4 === 0);
    }, POLL_MS);
    window.dispatchEvent(new Event("inbox-changed"));
    return () => clearInterval(t);
  }, [refresh]);

  // Braces matter: newer browsers return a Promise from scrollIntoView, and an effect may only return a clean-up function.
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [messages.length]);

  async function send(e?: React.FormEvent) {
    e?.preventDefault();
    const body = text.trim();
    if (!body) return;
    setBusy(true);
    setError("");
    try {
      const r = await fetch(`/api/chats/${id}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ body }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error ?? "Your message wasn't sent. Please try again.");
      setText("");
      setHint(d.hidden ? "We hid the phone number in your message. Numbers can be shared once a visit is confirmed." : "");
      await refresh();
    } catch (err) {
      setError(err instanceof Error && err.message !== "Failed to fetch" ? err.message : "You seem to be offline. Your message wasn't sent.");
    } finally {
      setBusy(false);
    }
  }

  const lastMine = [...messages].reverse().find((m) => m.mine && m.kind === "text");
  const typed = messages.some((m) => m.kind === "text" && m.mine);

  return (
    <div className="chat">
      {visit ? <VisitCard visit={visit} showChat={false} onChanged={() => refresh(true)} /> : null}

      <div className="chat-log" aria-live="polite">
        {messages.length === 0 ? <p className="muted small" style={{ textAlign: "center" }}>Say hello to {header.other_name}.</p> : null}
        {messages.map((m) =>
          m.kind === "event" ? (
            <div key={m.id} className="chat-event">
              <span>{m.mine ? "You" : header.other_name}: {m.body}</span>
              <time dateTime={m.created_at}>{time(m.created_at)}</time>
            </div>
          ) : (
            <div key={m.id} className={`bubble ${m.mine ? "mine" : ""}`}>
              <p>{m.body}</p>
              <time dateTime={m.created_at}>
                {time(m.created_at)}
                {m.mine && m === lastMine ? (m.read ? " · Seen" : " · Sent") : ""}
              </time>
            </div>
          ),
        )}
        {/* Leaves room for the sticky reply box (and the phone bottom bar) when scrolling to the newest message. */}
        <div ref={end} className="chat-end" />
      </div>

      {header.blocked_by_me || header.blocked_me ? (
        <div className="banner banner-info" role="status">
          {header.blocked_by_me
            ? `You blocked ${header.other_name}. They can't message you or book visits.`
            : "You can't send messages in this chat any more."}
        </div>
      ) : (
      <form className="chat-compose" onSubmit={send}>
        {header.role === "renter" && !typed ? (
          <div className="choices quick-row">
            {QUICK_QUESTIONS.slice(0, 4).map((q) => <button key={q} type="button" className="choice" onClick={() => setText(q)}>{q}</button>)}
          </div>
        ) : null}
        {hint ? <p className="small" role="status" style={{ margin: 0, color: "var(--warn-ink)" }}>{hint}</p> : null}
        {error ? <p className="error-text" role="alert" style={{ margin: 0 }}>{error}</p> : null}
        <div className="chat-input">
          <label className="sr-only" htmlFor="chat-text">Message</label>
          <textarea id="chat-text" className="input" rows={1} value={text} maxLength={1000} placeholder={`Message ${header.other_name}`}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && window.matchMedia("(pointer: fine)").matches) { e.preventDefault(); send(); } }} />
          <button className="btn btn-primary" disabled={busy || !text.trim()}>Send</button>
        </div>
        {!header.numbers_allowed ? <p className="tiny muted" style={{ margin: 0 }}>Phone numbers stay hidden until a visit is confirmed.</p> : null}
      </form>
      )}
    </div>
  );
}
