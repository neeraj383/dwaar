import Link from "next/link";
import { Celebrate } from "@/components/Celebrate";
import { notFound } from "next/navigation";
import { AuthError, requireUser } from "@/lib/auth";
import { chatHeader, chatMessages } from "@/lib/chat";
import { db } from "@/lib/db";
import { bhkLabel } from "@/lib/listing";
import { monthlyTotal, rupees } from "@/lib/money";
import { visitForPair } from "@/lib/visits";
import { ScamBanner } from "@/components/ScamBanner";
import { ChatThread } from "./ChatThread";
import { BlockButton } from "./BlockButton";
import { ReportButton } from "@/components/ReportButton";
import { PERSON_REASONS } from "@/lib/reports";

export const dynamic = "force-dynamic";
export const metadata = { title: "Chat" };

// One chat between a renter and an owner. Only those two can open it.
export default async function ChatPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ booked?: string }> }) {
  const { id: raw } = await params;
  const { booked } = await searchParams;
  const user = await requireUser(`/inbox/${raw}`);
  const id = Number(raw);
  if (!Number.isInteger(id) || id < 1) notFound();
  let header;
  try {
    header = chatHeader(user, id);
  } catch (err) {
    if (err instanceof AuthError) notFound();
    throw err;
  }
  const messages = chatMessages(user, id);
  const renterId = (db().prepare("SELECT renter_id FROM conversations WHERE id = ?").get(id) as { renter_id: number }).renter_id;
  const visit = visitForPair(header.listing_id, renterId, header.role);
  const listingHref = header.role === "owner" ? `/owner/listings/${header.listing_id}` : `/listing/${header.listing_id}`;

  return (
    <div className="wrap page">
      <div className="form-shell stack" style={{ paddingBottom: 0 }}>
        <Link href="/inbox" className="small">← Inbox</Link>
        {booked ? (
          <div className="banner banner-ok" role="status" data-celebrate>
            <Celebrate once={`booked-${id}`} />
            Visit request sent! {header.other_name} will confirm or suggest another time. We&apos;ll let you know here.
          </div>
        ) : null}
        <div className="chat-head card card-pad">
          <div>
            <h1 style={{ fontSize: "1.25rem", margin: 0 }}>{header.other_name}</h1>
            <Link href={listingHref} className="small">
              {header.role === "owner" ? "About your home: " : ""}{header.listing_title} · {bhkLabel(header.bhk)}{header.locality_name ? `, ${header.locality_name}` : ""}
            </Link>
          </div>
          <span className="small muted">{rupees(monthlyTotal(header.rent, header.maintenance))}/month</span>
        </div>
        <div className="row chat-tools">
          <ReportButton kind="person" conversationId={id} name={header.other_name} loggedIn reasons={PERSON_REASONS} />
          <BlockButton conversationId={id} name={header.other_name} blocked={header.blocked_by_me} />
        </div>
        {header.role === "renter" ? <ScamBanner /> : null}
        <ChatThread id={id} header={header} messages={messages} visit={visit ? JSON.parse(JSON.stringify(visit)) : null} />
      </div>
    </div>
  );
}
