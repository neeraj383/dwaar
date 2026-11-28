import { NextResponse } from "next/server";
import { apiUser, jsonError, readJson, route } from "@/lib/http";
import { removeSubscription, saveSubscription, subscriptionCount, vapidKeys } from "@/lib/push";
import { pushEndpointOk, pushKeysOk } from "@/lib/pushCore";

// GET /api/push/subscribe — logged in. The key the browser needs to subscribe, and how many devices are on.
export const GET = route(async () => {
  const user = await apiUser();
  return NextResponse.json({ publicKey: vapidKeys().publicKey, devices: subscriptionCount(user.id) });
});

// POST /api/push/subscribe — logged in. Turns notifications on for this browser (its PushSubscription as JSON).
export const POST = route(async (req) => {
  const user = await apiUser();
  const body = await readJson(req);
  const keys = (body?.keys ?? {}) as { p256dh?: unknown; auth?: unknown };
  if (!pushEndpointOk(body?.endpoint)) return jsonError("This browser's push service isn't one we can send to. Try Chrome, Edge, Firefox or Safari.", 400);
  if (!pushKeysOk(keys.p256dh, keys.auth)) return jsonError("The browser sent an incomplete subscription. Please turn notifications off and on again.", 400);
  const device = (req.headers.get("user-agent") ?? "").slice(0, 160) || null;
  saveSubscription(user.id, { endpoint: body!.endpoint as string, p256dh: keys.p256dh as string, auth: keys.auth as string }, device);
  return NextResponse.json({ ok: true, devices: subscriptionCount(user.id) });
});

// DELETE /api/push/subscribe — logged in. Turns notifications off for this browser ({ endpoint }).
export const DELETE = route(async (req) => {
  const user = await apiUser();
  const body = await readJson(req);
  if (typeof body?.endpoint !== "string") return jsonError("Send the subscription's endpoint.", 400);
  removeSubscription(user.id, body.endpoint);
  return NextResponse.json({ ok: true, devices: subscriptionCount(user.id) });
});
