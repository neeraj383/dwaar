import { ThemeToggle } from "@/components/ThemeToggle";
import { LangSwitch } from "@/components/LangSwitch";
import { getT } from "@/lib/i18n/server";
import { requireUser } from "@/lib/auth";
import { prettyPhone } from "@/lib/phone";
import { safeNext } from "@/lib/safeNext";
import { dateIN } from "@/lib/time";
import { LogoutButton } from "@/components/LogoutButton";
import { ProfileForm } from "./ProfileForm";
import { WhatsappToggle } from "./WhatsappToggle";
import { PushToggle } from "@/components/PushToggle";
import { DeleteAccount } from "./DeleteAccount";
import Link from "next/link";
import { db } from "@/lib/db";
import { welcomeAfterLogin } from "@/lib/onboarding";
import { searchPrefsOf } from "@/lib/onboardingData";

export const metadata = { title: "Your account" };

// Your profile: name, language and whether you rent out a home. Also data export and log out.
export default async function AccountPage({ searchParams }: { searchParams: Promise<{ welcome?: string; next?: string }> }) {
  const sp = await searchParams;
  const user = await requireUser("/account");
  const { t, locale } = await getT(); // Part 32
  const welcome = sp.welcome === "1";
  // A brand-new renter who started from a plain page goes on to the three welcome questions (Part 25).
  const start = safeNext(sp.next, user.role === "owner" ? "/owner" : "/");
  const afterName = welcome && !searchPrefsOf(user.id).onboarded && welcomeAfterLogin(start) ? `/welcome?next=${encodeURIComponent(start)}` : start;
  const whatsapp = !!(db().prepare("SELECT whatsapp_opt_in FROM users WHERE id = ?").get(user.id) as { whatsapp_opt_in: number }).whatsapp_opt_in;
  return (
    <div className="wrap page">
      <div className="narrow stack">
        <div>
          <h1 style={{ fontSize: "1.6rem" }}>{welcome ? "Welcome! One last step" : "Your account"}</h1>
          <p className="muted">
            {welcome
              ? "Tell us your name so owners and renters know who they're talking to."
              : `${prettyPhone(user.phone)} · member since ${dateIN(user.created_at)}`}
          </p>
        </div>
        <ProfileForm
          initial={{ name: user.name || "", language: user.language, role: user.role }}
          next={welcome ? afterName : null}
        />
        {!welcome ? (
          <div className="card card-pad stack">
            <h2 style={{ fontSize: "1.1rem" }}>Visits and updates</h2>
            <PushToggle />
            <ThemeToggle id="theme-account" />
            <LangSwitch locale={locale} t={t} id="lang-account" />
            <WhatsappToggle initial={whatsapp} />
            <p className="tiny muted" style={{ margin: 0 }}>Updates always show in your Inbox. WhatsApp messages go to {prettyPhone(user.phone)}.</p>
            <div className="row">
              <Link href="/me" className="btn btn-ghost btn-sm">My renting</Link>
              <Link href="/visits" className="btn btn-ghost btn-sm">My visits</Link>
              <Link href="/trips" className="btn btn-ghost btn-sm">My trips</Link>
              <Link href="/searches" className="btn btn-ghost btn-sm">Saved searches</Link>
              <Link href="/about-you" className="btn btn-ghost btn-sm">About you</Link>
              <Link href="/inbox" className="btn btn-ghost btn-sm">Inbox</Link>
            </div>
          </div>
        ) : null}
        {!welcome ? (
          <div className="card card-pad stack">
            <h2 style={{ fontSize: "1.1rem" }}>Your data</h2>
            <p className="muted small" style={{ margin: 0 }}>
              Download a copy of everything we hold about you, or delete your account.
            </p>
            <div className="row">
              <a className="btn btn-ghost btn-sm" href="/api/me/export">Download my data</a>
              <LogoutButton />
            </div>
            {user.admin_role ? <p className="tiny muted" style={{ margin: 0 }}>Admin accounts can't be deleted here. Ask a super-admin to remove your role first.</p> : <DeleteAccount isOwner={user.role === "owner"} />}
          </div>
        ) : null}
      </div>
    </div>
  );
}
