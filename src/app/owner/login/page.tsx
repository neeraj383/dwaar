import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { safeNext } from "@/lib/safeNext";
import { AuthPage } from "@/components/AuthPage";

export const metadata = { title: "Log in to list your home" };

// The listers' front door (Part 29): homes to rent or sell, PGs and stays. New accounts are made as owners.
export default async function OwnerLoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const sp = await searchParams;
  const next = safeNext(sp.next, "/owner");
  if (await getCurrentUser()) redirect(next);
  return <AuthPage door="lister" next={next} />;
}
