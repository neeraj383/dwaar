"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

// Smooth page changes (Part 27). A click on a link to another page of ours runs the navigation inside the browser's
// view transition: the old page fades out, the new one fades in, and a home's photo glides from its card into its
// page (both carry view-transition-name: home-<id>, see globals.css). It waits until the new page is on screen
// (the page template is replaced), at most 1.5 s, so a slow page never freezes the old one. Nothing happens under
// "reduce motion", in browsers without view transitions, or for new-tab, download, hash and other-site links.
export function ViewTransitions() {
  const router = useRouter();
  useEffect(() => {
    const d = document as Document & { startViewTransition?: (cb: () => Promise<void>) => { finished: Promise<void>; skipTransition(): void } };
    if (typeof d.startViewTransition !== "function") return;
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || (a.target && a.target !== "_self") || a.hasAttribute("download") || a.dataset.noMorph !== undefined) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin) return;
      if (url.pathname === location.pathname && url.search === location.search) return; // same page or a #hash
      if (url.pathname.startsWith("/api/")) return;
      e.preventDefault(); // Next's <Link> skips its own navigation when the click was already handled
      const before = document.querySelector("#main > .page-enter");
      const to = url.pathname + url.search + url.hash;
      let pushed = false;
      const go = () => { if (!pushed) { pushed = true; router.push(to); } };
      const t = d.startViewTransition!(() => new Promise<void>((resolve) => {
        const done = () => { obs.disconnect(); window.clearTimeout(timer); resolve(); };
        const obs = new MutationObserver(() => {
          const now = document.querySelector("#main > .page-enter");
          if (now && now !== before) done();
        });
        obs.observe(document.getElementById("main") ?? document.body, { childList: true, subtree: false });
        const timer = window.setTimeout(done, 1500);
        go();
      }));
      // The browser runs the callback on its next frame. If it hasn't within 300 ms (a hidden or frozen tab), skip
      // the animation and just go.
      window.setTimeout(() => { if (!pushed) { t.skipTransition(); go(); } }, 300);
      t.finished.catch(() => {});
    };
    document.addEventListener("click", onClick, true);
    return () => { document.removeEventListener("click", onClick, true); };
  }, [router]);
  return null;
}
