import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { safeNext } from "@/lib/safeNext";
import { AuthPage } from "@/components/AuthPage";

export const metadata = { title: "Log in to find a home" };

// The seekers' front door (Part 29): rent, buy or stay. Listers have their own at /owner/login; old ?as=owner links go
// there. ?next= is where to go afterwards.
export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; as?: string }> }) {
  const sp = await searchParams;
  if (sp.as === "owner") redirect(`/owner/login${sp.next ? `?next=${encodeURIComponent(sp.next)}` : ""}`);
  const next = safeNext(sp.next);
  if (await getCurrentUser()) redirect(next);
  return <AuthPage door="seeker" next={next} />;
}
