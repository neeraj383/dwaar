import Link from "next/link";

// Shown to logged-in people without admin access.
export function AdminForbidden() {
  return (
    <div className="wrap page">
      <div className="narrow card card-pad empty">
        <h1 style={{ fontSize: "1.4rem" }}>This area is for our team</h1>
        <p className="muted">Your account doesn&apos;t have admin access. If you think it should, ask a super-admin.</p>
        <Link href="/" className="btn btn-secondary">Back to homes</Link>
      </div>
    </div>
  );
}
