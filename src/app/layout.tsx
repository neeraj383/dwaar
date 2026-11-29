import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { Baloo_2, Inter, Manrope, Noto_Sans_Devanagari, Noto_Sans_Kannada } from "next/font/google";
import { getCurrentUser } from "@/lib/auth";
import { LogoMark, Wordmark, appName } from "@/components/Logo";
import { BottomNav } from "@/components/BottomNav";
import { DataSaverToggle } from "@/components/DataSaverToggle";
import { AppSetup } from "@/components/AppSetup";
import { ViewTransitions } from "@/components/ViewTransitions";
import { InstallApp } from "@/components/InstallApp";
import { THEME_SCRIPT, ThemeToggle } from "@/components/ThemeToggle";
import { LangSwitch } from "@/components/LangSwitch";
import { LangMenu } from "@/components/LangMenu";
import { getT } from "@/lib/i18n/server";
import { LOCALES } from "@/lib/i18n";
import { Search } from "@/components/Icons";
import { savedIds } from "@/lib/shortlist";
import { unreadMessages } from "@/lib/chat";
import { unreadUpdates } from "@/lib/notify";
import "./globals.css";

// Fonts (2026-11-30, chosen by the user): Inter for text, prices and buttons, Manrope for headings and the wordmark
// (Latin only, both variable). Hindi, Marathi and Kannada get their matching Noto Sans script: only the visitor's
// language is switched on (its class sets --font-script), it's never preloaded, and its unicode range means English
// pages download nothing extra.
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const manrope = Manrope({ subsets: ["latin"], variable: "--font-manrope", display: "swap" });
// The wordmark only (2026-11-30, chosen by the user): Baloo 2 ExtraBold, rounded and warm, by Ek Type (an Indian studio).
const baloo = Baloo_2({ subsets: ["latin"], weight: ["800"], variable: "--font-logo", display: "swap" });
// (next/font needs each call written out with literal options.)
const deva = Noto_Sans_Devanagari({ subsets: ["devanagari"], variable: "--font-script", display: "swap", preload: false, adjustFontFallback: false });
const knda = Noto_Sans_Kannada({ subsets: ["kannada"], variable: "--font-script", display: "swap", preload: false, adjustFontFallback: false });
// Only the fully translated scripts (Devanagari for Hindi and Marathi, and Kannada) get a web font: next/font writes
// an @font-face for every subset of each family into the shared stylesheet, and the listing page has no room for
// five more. Tamil, Telugu, Bengali, Malayalam and Gujarati use the phone's own fonts for now.
const SCRIPT_FONT: Partial<Record<keyof typeof LOCALES, string>> = { hi: deva.variable, mr: deva.variable, kn: knda.variable };

// The tab title follows the visitor's language (Part 33); page titles themselves stay English for search engines.
export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return {
  title: { default: `${appName()} · ${t("hdr.tagline")}`, template: `%s · ${appName()}` },
  description:
    "See the home before you visit. Verified 360° tours of rental homes in Bengaluru, shot by the owners themselves.",
  metadataBase: new URL(process.env.PUBLIC_URL || "http://localhost:3000"),
  // The installed app (Part 15): iPhone home-screen icon and full-screen launch.
  icons: { apple: "/icons/apple-touch-icon.png" },
  appleWebApp: { capable: true, title: appName(), statusBarStyle: "default" },
  };
}

// viewportFit "cover": the installed app fills the screen; CSS keeps content clear of notches (safe-area insets).
export const viewport: Viewport = { themeColor: "#075e56", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  const isOwner = user?.role === "owner";
  const savedCount = savedIds(user?.id).size;
  const unread = user ? unreadMessages(user.id) + unreadUpdates(user.id) : 0;
  const { t, locale } = await getT(); // Part 32
  return (
    // suppressHydrationWarning: the theme script sets data-theme on <html> before React starts (Part 31).
    <html lang={LOCALES[locale].html} className={`${inter.variable} ${manrope.variable} ${baloo.variable} ${SCRIPT_FONT[locale] ?? ""}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="has-bottom-nav">
        <a href="#main" className="skip-link">{t("skip")}</a>
        <AppSetup />
        <ViewTransitions />
        <header className="site-header">
          <div className="wrap">
            <Link href="/" className="logo" aria-label={`${appName()} home`}>
              <LogoMark onDark />
              <span>
                <Wordmark />
                <small>{t("hdr.tagline")}</small>
              </span>
            </Link>
            {/* The search pill (Part 21, like Airbnb's): one tap to search; the full filters live on /rent. */}
            <Link href="/rent" className="hdr-search" aria-label={t("hdr.searchAria")}>
              <span className="hs-part hs-where"><b>{t("hdr.where")}</b><span>{t("hdr.allCity")}</span></span>
              <span className="hs-part hs-mid"><b>{t("hdr.budget")}</b><span>{t("hdr.any")}</span></span>
              <span className="hs-part hs-size"><b>{t("hdr.size")}</b><span>{t("hdr.anyBhk")}</span></span>
              <span className="hs-go" aria-hidden="true"><Search size={16} /></span>
            </Link>
            <nav className="nav" aria-label="Main">
              <Link href="/rent" className="nav-hide-sm">{t("nav.rent")}</Link>
              <Link href="/shortlist" className="nav-hide-sm">{t("nav.shortlist")}{savedCount ? ` (${savedCount})` : ""}</Link>
              <Link href={isOwner ? "/owner" : "/owner/login"} className="nav-hide-sm">
                {isOwner ? t("nav.myHomes") : t("nav.listHome")}
              </Link>
              {user ? <Link href="/me" className="nav-hide-md">{t("nav.myRenting")}</Link> : null}
              {user ? <Link href="/inbox" className="nav-hide-sm">{t("nav.inbox")}{unread ? ` (${unread})` : ""}</Link> : null}
              {user?.admin_role ? <Link href="/admin" className="nav-hide-sm">{t("nav.admin")}</Link> : null}
              <LangMenu locale={locale} label={t("lang.label")} />
              {user ? (
                <Link href="/account" className="btn btn-ghost btn-sm">
                  {user.name?.split(" ")[0] || t("nav.account")}
                </Link>
              ) : (
                <Link href="/login" className="btn btn-primary btn-sm">{t("nav.login")}</Link>
              )}
            </nav>
          </div>
        </header>
        <main id="main" tabIndex={-1}>{children}</main>
        <BottomNav loggedIn={!!user} isOwner={isOwner} savedCount={savedCount} unread={unread}
          labels={{ home: t("bn.home"), search: t("bn.search"), shortlist: t("nav.shortlist"), inbox: t("nav.inbox"), myHomes: t("nav.myHomes"), me: t("bn.me"), login: t("nav.login") }} />
        {/* The footer: the brand and the no-token promise, three link columns, then the device settings. */}
        <footer className="site-footer">
          <div className="wrap">
            <div className="foot-grid">
              <div className="foot-brand">
                <span className="logo"><LogoMark onDark /><b><Wordmark /></b></span>
                <p>{t("foot.noToken")}</p>
              </div>
              <nav aria-labelledby="foot-explore">
                <h2 id="foot-explore" className="foot-h">{t("foot.explore")}</h2>
                <Link href="/rent">{t("foot.rent")}</Link>
                <Link href="/3d">{t("foot.threeD")}</Link>
                <Link href="/shortlist">{t("nav.shortlist")}</Link>
              </nav>
              <nav aria-labelledby="foot-owners">
                <h2 id="foot-owners" className="foot-h">{t("foot.owners")}</h2>
                <Link href={isOwner ? "/owner" : "/owner/login"}>{t("nav.listHome")}</Link>
                <Link href="/how-to-shoot">{t("foot.howShoot")}</Link>
              </nav>
              <nav aria-labelledby="foot-about">
                <h2 id="foot-about" className="foot-h">{appName()}</h2>
                <Link href="/privacy">{t("foot.privacy")}</Link>
                <Link href="/terms">{t("foot.terms")}</Link>
                <Link href="/team">{t("foot.team")}</Link>
              </nav>
            </div>
            <div className="foot-settings small">
              <DataSaverToggle label={t("set.dataSaver")} /><ThemeToggle id="theme-footer" labels={{ look: t("set.look"), auto: t("set.auto"), light: t("set.light"), dark: t("set.dark") }} /><LangSwitch locale={locale} t={t} id="lang-footer" /><InstallApp />
            </div>
            {locale !== "en" ? <p className="tiny">{t("lang.beta")}</p> : null}
            <p className="tiny foot-copy">© {new Date().getFullYear()} {appName()} · {t("foot.made")}</p>
          </div>
        </footer>
      </body>
    </html>
  );
}
