"use client";
import Link from "next/link";
import { Calendar, Chat } from "@/components/Icons";

type Props = {
  listingId: number;
  monthly: string; // already formatted, e.g. "₹26,500" (or a sale price)
  unit?: string; // Part 29: "asking price" for a home for sale
  loggedIn: boolean;
  conversationId: number | null;
  activeVisit: { label: string; status: string } | null;
  stay?: boolean; // Part 30: the button scrolls to the "Book a stay" box instead of booking a visit
};

// On phones the price box sits below the whole listing, so this bar stays at the bottom of the screen:
// the monthly total, a chat button and "Book a visit". It opens the same sheets as the buttons in the price box.
export function MobileBookBar({ listingId, monthly, unit, loggedIn, conversationId, activeVisit, stay }: Props) {
  const login = (what: string) => `/login?next=${encodeURIComponent(`/listing/${listingId}?${what}=1`)}`;
  return (
    <div className="book-bar" role="region" aria-label="Book this home">
      <div className="book-bar-price">
        <b>{monthly}</b>
        <span>{unit ?? "/ month, all in"}</span>
      </div>
      {conversationId ? (
        <Link href={`/inbox/${conversationId}`} className="btn btn-ghost book-bar-chat" aria-label="Open your chat with the owner"><Chat size={20} /></Link>
      ) : loggedIn ? (
        <button type="button" className="btn btn-ghost book-bar-chat" aria-label="Message the owner" onClick={() => window.dispatchEvent(new Event("dwaar:ask"))}><Chat size={20} /></button>
      ) : (
        <Link href={login("ask")} className="btn btn-ghost book-bar-chat" aria-label="Message the owner"><Chat size={20} /></Link>
      )}
      {stay ? (
        <a href="#stay" className="btn btn-primary book-bar-cta"><Calendar size={18} /> Book a stay</a>
      ) : activeVisit ? (
        <Link href="/visits" className="btn btn-primary book-bar-cta">{activeVisit.status === "confirmed" ? "Visit confirmed" : "Visit requested"}</Link>
      ) : loggedIn ? (
        <button type="button" className="btn btn-primary book-bar-cta" onClick={() => window.dispatchEvent(new Event("dwaar:book"))}><Calendar size={18} /> Book a visit</button>
      ) : (
        <Link href={login("book")} className="btn btn-primary book-bar-cta"><Calendar size={18} /> Book a visit</Link>
      )}
    </div>
  );
}
