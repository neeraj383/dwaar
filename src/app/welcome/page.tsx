import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { allLocalities, popularAreas } from "@/lib/queries";
import { safeNext } from "@/lib/safeNext";
import { searchPrefsOf } from "@/lib/onboardingData";
import { WelcomeFlow } from "./WelcomeFlow";
import "./welcome.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Welcome", robots: { index: false } };

// The renter welcome (Part 25): three quick questions, then their homes. Shown once after signing up from a plain
// start (not when they logged in to save or book something), and any time from My renting.
export default async function WelcomePage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const user = await requireUser("/welcome");
  if (user.role === "owner") redirect("/owner");
  const sp = await searchParams;
  const { prefs } = searchPrefsOf(user.id);
  const popular = popularAreas(8).map((a) => ({ slug: a.slug, name: a.name }));
  const all = allLocalities().map((l) => ({ slug: l.slug, name: l.name }));
  const whatsapp = !!(db().prepare("SELECT whatsapp_opt_in FROM users WHERE id = ?").get(user.id) as { whatsapp_opt_in: number }).whatsapp_opt_in;
  return (
    <div className="wrap page">
      <div className="narrow">
        <WelcomeFlow
          name={user.name?.split(" ")[0] ?? ""}
          popular={popular}
          all={all}
          initial={prefs}
          whatsapp={whatsapp}
          skipTo={safeNext(sp.next, "/")}
        />
      </div>
    </div>
  );
}
