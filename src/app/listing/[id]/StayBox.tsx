"use client";
import dynamic from "next/dynamic";
import { useState } from "react";
import type { StayUnit } from "@/lib/stays/pricing";

// The "Book a stay" box (Part 30): prices and house rules are server-rendered around it; the booking form itself is
// downloaded only when the guest taps "Check dates", so the home page stays light.
const StayBooker = dynamic(() => import("./StayBooker"), { ssr: false, loading: () => <p className="small muted">Loading…</p> });

type Props = {
  listingId: number; units: StayUnit[]; prices: { price_hour: number | null; price_night: number | null; price_month: number | null; min_hours: number };
  maxGuests: number; checkin: string; loggedIn: boolean; needsName: boolean; today: string;
};

export function StayBox({ label = "Check dates and book", ...props }: Props & { label?: string }) {
  const [open, setOpen] = useState(false);
  return open ? <StayBooker {...props} /> : (
    <button type="button" className="btn btn-primary btn-block" onClick={() => setOpen(true)}>{label}</button>
  );
}
