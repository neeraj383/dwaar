"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

type Labels = { home: string; search: string; shortlist: string; inbox: string; myHomes: string; me: string; login: string };
const EN: Labels = { home: "Home", search: "Search", shortlist: "Shortlist", inbox: "Inbox", myHomes: "My homes", me: "Me", login: "Log in" };
// labels: translated on the server (Part 32), so no dictionary is sent to the browser.
type Props = { loggedIn: boolean; isOwner: boolean; savedCount: number; unread: number; labels?: Labels };

// Screens that have their own bottom buttons (or are full screen) don't show the bar.
// (A listing page has its own fixed Book bar on phones instead.)
const HIDE = [/^\/owner\/listings\/\d+\/(edit|capture)/, /^\/login/, /^\/listing\/\d+/];

// Thumb-friendly bar on phones: Home, Search, Shortlist (with count), Inbox (unread), and My homes or Account.
export function BottomNav({ loggedIn, isOwner, savedCount, unread, labels: L = EN }: Props) {
  const path = usePathname();
  const [count, setCount] = useState(savedCount);
  const [inbox, setInbox] = useState(unread);

  useEffect(() => setCount(savedCount), [savedCount]);
  useEffect(() => setInbox(unread), [unread]);
  // Unread chats and updates: refreshed every 30 s, and right away when a chat or visit changes.
  useEffect(() => {
    if (!loggedIn) return;
    const refresh = () => {
      if (document.visibilityState !== "visible") return;
      fetch("/api/inbox").then((r) => (r.ok ? r.json() : null)).then((d) => d && setInbox(d.total)).catch(() => {});
    };
    const t = setInterval(refresh, 30_000);
    window.addEventListener("inbox-changed", refresh);
    return () => { clearInterval(t); window.removeEventListener("inbox-changed", refresh); };
  }, [loggedIn]);
  useEffect(() => {
    if (!loggedIn) return;
    const refresh = () => fetch("/api/shortlist").then((r) => (r.ok ? r.json() : null)).then((d) => d && setCount(d.ids.length)).catch(() => {});
    window.addEventListener("shortlist-changed", refresh);
    return () => window.removeEventListener("shortlist-changed", refresh);
  }, [loggedIn]);

  if (HIDE.some((re) => re.test(path))) return null;
  const items = [
    { href: "/", label: L.home, icon: <path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z" />, active: path === "/" },
    { href: "/rent", label: L.search, icon: <><circle cx="11" cy="11" r="6" /><path d="M20 20l-4.5-4.5" /></>, active: path.startsWith("/rent") || path.startsWith("/listing") },
    { href: "/shortlist", label: L.shortlist, icon: <path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.5-7 10-7 10z" />, active: path.startsWith("/shortlist") || path.startsWith("/compare"), badge: loggedIn && count ? count : 0 },
    { href: loggedIn ? "/inbox" : "/login?next=/inbox", label: L.inbox, icon: <path d="M4 5h16v11H9l-5 4V5z" />, active: path.startsWith("/inbox") || path.startsWith("/visits"), badge: loggedIn && inbox ? inbox : 0 },
    isOwner
      ? { href: "/owner", label: L.myHomes, icon: <><rect x="4" y="4" width="16" height="16" rx="3" /><path d="M9 12h6M12 9v6" /></>, active: path.startsWith("/owner") }
      : { href: loggedIn ? "/me" : "/login", label: loggedIn ? L.me : L.login, icon: <><circle cx="12" cy="8" r="4" /><path d="M4 20c1.5-4 4.5-6 8-6s6.5 2 8 6" /></>, active: path.startsWith("/me") || path.startsWith("/account") },
  ];
  return (
    <nav className="bottom-nav" aria-label="Quick links">
      {items.map((it) => (
        <Link key={it.href} href={it.href} aria-current={it.active ? "page" : undefined}>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{it.icon}</svg>
          {it.label}
          {it.badge ? <span className="badge" aria-label={it.href.includes("inbox") ? `${it.badge} unread` : `${it.badge} saved`}>{it.badge > 99 ? "99+" : it.badge}</span> : null}
        </Link>
      ))}
    </nav>
  );
}
