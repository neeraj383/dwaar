import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { MAX_SAVED, savedSearchesOf } from "@/lib/savedSearches";
import { SearchList } from "./SearchList";

export const dynamic = "force-dynamic";
export const metadata = { title: "Saved searches", robots: { index: false } };

// Saved searches (Part 31): each with alerts on or off. New homes that match arrive in Inbox → Updates, and as a
// notification on devices where they turned notifications on (and on WhatsApp if they chose that).
export default async function SearchesPage() {
  const user = await requireUser("/searches");
  const searches = JSON.parse(JSON.stringify(savedSearchesOf(user.id)));
  return (
    <div className="wrap page">
      <div className="form-shell stack" style={{ paddingBottom: 0 }}>
        <h1 style={{ fontSize: "1.5rem", margin: 0 }}>Saved searches</h1>
        <p className="muted" style={{ margin: 0 }}>
          When a new home matches a search with alerts on, we tell you once in Inbox → Updates (and on this device if
          notifications are on). You can keep {MAX_SAVED}.
        </p>
        {searches.length ? <SearchList searches={searches} /> : (
          <div className="card empty">
            <h3>No saved searches yet</h3>
            <p className="muted">Search for homes, set your filters, then tap <b>🔔 Save search</b>.</p>
            <Link href="/rent" className="btn btn-primary">Search homes</Link>
          </div>
        )}
        <p className="small" style={{ margin: 0 }}><Link href="/account">Notification settings</Link></p>
      </div>
    </div>
  );
}
