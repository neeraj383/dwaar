import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { NewListingStart } from "./NewListingStart";

export const metadata = { title: "List a new home" };

// Start a listing: paste an existing ad to fill the form, or start from scratch.
export default async function NewListingPage() {
  const user = await requireUser("/owner/new");
  if (user.role !== "owner") {
    return (
      <div className="wrap page">
        <div className="narrow card card-pad empty">
          <h1 style={{ fontSize: "1.4rem" }}>Renting out a home?</h1>
          <p className="muted">Switch your account to owner first. You can switch back any time.</p>
          <Link href="/account" className="btn btn-primary">Switch to owner</Link>
        </div>
      </div>
    );
  }
  return (
    <div className="wrap page">
      <div className="form-shell stack" style={{ paddingBottom: 0 }}>
        <Link href="/owner" className="small">← My homes</Link>
        <div>
          <h1 style={{ fontSize: "1.6rem" }}>List a new home</h1>
          <p className="muted">Five short steps, saved as you go. You can stop and come back any time.</p>
        </div>
        <NewListingStart />
      </div>
    </div>
  );
}
