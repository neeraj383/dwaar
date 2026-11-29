import Link from "next/link";
import { otpMode } from "@/lib/auth";
import { LogoMark, Wordmark, appName } from "@/components/Logo";
import { Calendar, Camera, Chat, Lock, Rupee, ShieldCheck } from "@/components/Icons";
import { LoginForm } from "@/app/login/LoginForm";
import "./auth.css";
import { getT } from "@/lib/i18n/server";
import { subset } from "@/lib/i18n";

// The two front doors (Part 29): /login for people looking for a home (rent, buy or stay) and /owner/login for people
// listing one. Same phone-code login underneath; each has its own picture, words and destination.
const DOORS = {
  seeker: {
    photo: "/sample/bedroom-6.webp",
    welcome: "Find a home you'll love.",
    sub: "Rent, buy or stay. Walk through it before you visit.",
    title: "Log in to find a home",
    lead: "Save homes, book visits and chat with owners. One code to your mobile.",
    reasons: [
      { icon: <ShieldCheck size={18} />, text: "Tours filmed at the home, inside our app." },
      { icon: <Chat size={18} />, text: "Talk to owners directly. No brokers, no brokerage." },
      { icon: <Lock size={18} />, text: "Your number stays hidden from owners." },
    ],
    other: { href: "/owner/login", text: "Listing a home or a stay? Log in here" },
  },
  lister: {
    photo: "/sample/building-3.webp",
    welcome: "Your home, seen by the right people.",
    sub: "Rent it out, sell it, or host stays by the hour, night or month.",
    title: "Log in to list your home",
    lead: "List a home, shoot its tour and handle visits and bookings in one place.",
    reasons: [
      { icon: <Camera size={18} />, text: "A verified tour from your phone in about 10 minutes." },
      { icon: <Calendar size={18} />, text: "Visits and stay bookings, confirmed by you." },
      { icon: <Rupee size={18} />, text: "Free to list. No brokers between you and renters." },
    ],
    other: { href: "/login", text: "Looking for a home? Log in here" },
  },
} as const;

export async function AuthPage({ door, next }: { door: keyof typeof DOORS; next: string }) {
  // Part 32: the seekers' door speaks the visitor's language (the listers' door and the form stay English for now).
  const { t, locale } = await getT();
  const base = DOORS[door];
  const d = door === "seeker" ? {
    ...base, welcome: t("auth.welcome"), sub: t("auth.sub"), title: t("auth.title"), lead: t("auth.lead"),
    reasons: base.reasons.map((r, i) => ({ ...r, text: t((["auth.r1", "auth.r2", "auth.r3"] as const)[i]) })),
    other: { ...base.other, text: t("auth.other") },
  } : base;
  return (
    <div className={`wrap auth auth-${door}`}>
      <aside className="auth-art" aria-label={`Why ${appName()}`}>
        {/* Decorative brand photo (public/sample, Unsplash); not a listing. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="auth-photo" src={d.photo} alt="" fetchPriority="high" />
        <div className="auth-art-copy">
          <span className="auth-brand"><LogoMark size={36} /> <Wordmark /></span>
          <p className="auth-welcome">{d.welcome}</p>
          <p className="auth-sub">{d.sub}</p>
          <ul className="auth-reasons">
            {d.reasons.map((r) => <li key={r.text}><span>{r.icon}</span>{r.text}</li>)}
          </ul>
        </div>
      </aside>
      <div className="auth-form">
        <LoginForm next={next} intent={door === "lister" ? "owner" : "renter"} fixedIntent title={d.title} lead={d.lead} devMode={otpMode() === "dev"} msgs={locale === "en" ? undefined : subset(locale, ["login."])} />
        <p className="auth-switch"><Link href={`${d.other.href}${next && next !== "/" ? `?next=${encodeURIComponent(next)}` : ""}`}>{d.other.text} →</Link></p>
        <p className="auth-foot">
          We never ask for money before a visit. <a href="/terms">Terms</a> · <a href="/privacy">Privacy notice</a>
        </p>
      </div>
    </div>
  );
}
