import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { inbox } from "@/lib/chat";
import { bhkLabel } from "@/lib/listing";
import { updatesFor } from "@/lib/notify";
import { dateTimeIN, slotLabel } from "@/lib/time";
import { Chat } from "@/components/Icons";
import { MarkUpdatesRead } from "./MarkUpdatesRead";

export const dynamic = "force-dynamic";
export const metadata = { title: "Inbox" };

// Chats (as a renter and as an owner) and updates (visit confirmations, reminders, new requests).
export default async function InboxPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const user = await requireUser("/inbox");
  const tab = (await searchParams).tab === "updates" ? "updates" : "chats";
  const chats = inbox(user.id);
  const updates = updatesFor(user.id);
  const unreadChats = chats.reduce((n, c) => n + c.unread, 0);
  const unreadUpdates = updates.filter((u) => !u.read_at).length;

  return (
    <div className="wrap page">
      <div className="form-shell stack" style={{ paddingBottom: 0 }}>
        <h1 style={{ fontSize: "1.5rem", margin: 0 }}>Inbox</h1>
        <div className="tabs" role="tablist">
          <Link href="/inbox" role="tab" aria-selected={tab === "chats"}>Chats{unreadChats ? <span className="badge">{unreadChats}</span> : null}</Link>
          <Link href="/inbox?tab=updates" role="tab" aria-selected={tab === "updates"}>Updates{unreadUpdates ? <span className="badge">{unreadUpdates}</span> : null}</Link>
        </div>

        {tab === "chats" ? (
          chats.length ? (
            <ul className="inbox-list card">
              {chats.map((c) => (
                <li key={c.id}>
                  <Link href={`/inbox/${c.id}`} className={c.unread ? "unread" : ""}>
                    <div className="row" style={{ justifyContent: "space-between", flexWrap: "nowrap" }}>
                      <b>{c.other_name}</b>
                      <span className="tiny muted">{c.last_message_at ? dateTimeIN(c.last_message_at) : ""}</span>
                    </div>
                    <div className="small muted inbox-about">
                      {c.role === "owner" ? "Your home: " : ""}{c.listing_title || bhkLabel(c.bhk)}{c.locality_name ? ` · ${c.locality_name}` : ""}
                    </div>
                    <div className="row" style={{ justifyContent: "space-between", flexWrap: "nowrap", gap: 8 }}>
                      <span className="small inbox-last">{c.last_mine ? "You: " : ""}{c.last_body ?? ""}</span>
                      {c.unread ? <span className="badge">{c.unread}</span> : null}
                    </div>
                    {c.visit_status === "requested" || c.visit_status === "confirmed" ? (
                      <span className={`chip ${c.visit_status === "confirmed" ? "chip-verified" : "chip-warn"}`}>
                        {c.visit_status === "confirmed" ? "Visit" : (c.visit_awaiting === c.role ? "Reply needed" : "Visit requested")} · {slotLabel(c.visit_slot!)}
                      </span>
                    ) : null}
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <div className="card empty">
              <span className="icon-badge" style={{ margin: "0 auto 8px" }}><Chat size={22} /></span>
              <h3>No chats yet</h3>
              <p className="muted">When you message an owner or book a visit, the chat shows up here. Your phone number stays private.</p>
              <Link href="/rent" className="btn btn-primary">Find a home</Link>
            </div>
          )
        ) : (
          <>
            <MarkUpdatesRead count={unreadUpdates} />
            {updates.length ? (
              <ul className="inbox-list card">
                {updates.map((u) => (
                  <li key={u.id}>
                    <Link href={u.link ?? "/inbox"} className={u.read_at ? "" : "unread"}>
                      <div className="row" style={{ justifyContent: "space-between", flexWrap: "nowrap", alignItems: "flex-start" }}>
                        <b>{u.title}</b>
                        <span className="tiny muted" style={{ whiteSpace: "nowrap" }}>{dateTimeIN(u.sent_at)}</span>
                      </div>
                      {u.body ? <div className="small muted">{u.body}</div> : null}
                      {u.whatsapp_at ? <span className="tiny muted">Also sent on WhatsApp</span> : null}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="card empty">
                <h3>No updates yet</h3>
                <p className="muted">Visit confirmations and reminders will show up here.</p>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
