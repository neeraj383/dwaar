import Link from "next/link";

// Shown for unknown pages and for listings that are no longer live.
export default function NotFound() {
  return (
    <div className="wrap page">
      <div className="narrow card card-pad empty">
        <h1 style={{ fontSize: "1.4rem" }}>We couldn't find that page</h1>
        <p className="muted">The home may have been rented out or paused by the owner. There are plenty more to tour.</p>
        <Link href="/rent" className="btn btn-primary">See homes for rent</Link>
      </div>
    </div>
  );
}
