// Grey placeholder shapes shown instantly while a page loads on a slow connection (Next's loading.tsx).
// Only for pages that never redirect or answer 404 (now just /rent): a loading screen makes Next send
// "200 OK" straight away, which turns redirects and 404s into client-side ones.
// No headings or form fields inside, so screen readers just hear "Loading".

export function SkeletonCard() {
  return (
    <div className="card sk-card" aria-hidden="true">
      <div className="sk sk-art" />
      <div className="sk-body">
        <div className="sk sk-line" style={{ width: "80%" }} />
        <div className="sk sk-line" style={{ width: "45%" }} />
        <div className="sk sk-line" style={{ width: "65%" }} />
      </div>
    </div>
  );
}

export function SkeletonGrid({ count = 6 }: { count?: number }) {
  return (
    <div className="listing-grid">
      {Array.from({ length: count }, (_, i) => <SkeletonCard key={i} />)}
    </div>
  );
}

export function SkeletonPage({ children }: { children: React.ReactNode }) {
  return (
    <div className="wrap page" role="status" aria-live="polite">
      <span className="sr-only">Loading…</span>
      {children}
    </div>
  );
}

export function SkeletonLines({ lines = 3 }: { lines?: number }) {
  return (
    <div className="card card-pad" aria-hidden="true">
      {Array.from({ length: lines }, (_, i) => <div key={i} className="sk sk-line" style={{ width: `${90 - i * 15}%` }} />)}
    </div>
  );
}
