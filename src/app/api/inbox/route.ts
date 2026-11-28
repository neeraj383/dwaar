import { NextResponse } from "next/server";
import { unreadMessages } from "@/lib/chat";
import { apiUser, route } from "@/lib/http";
import { markUpdatesRead, unreadUpdates } from "@/lib/notify";

// GET /api/inbox — logged-in users. Unread counts for the Inbox badge.
export const GET = route(async () => {
  const user = await apiUser();
  const messages = unreadMessages(user.id);
  const updates = unreadUpdates(user.id);
  return NextResponse.json({ messages, updates, total: messages + updates }, { headers: { "cache-control": "no-store" } });
});

// POST /api/inbox — logged-in users. Marks all your updates as read.
export const POST = route(async () => {
  const user = await apiUser();
  markUpdatesRead(user.id);
  return NextResponse.json({ ok: true });
});
