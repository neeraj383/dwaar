import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { shortlist } from "@/lib/shortlist";
import { ShortlistClient } from "./ShortlistClient";

export const dynamic = "force-dynamic";
export const metadata = { title: "Your shortlist" };

// Saved homes with private notes. Pick up to 3 to compare side by side.
export default async function ShortlistPage() {
  const user = await requireUser("/shortlist");
  const homes = shortlist(user.id);
  return (
    <div className="wrap page stack">
      <div>
        <h1 style={{ fontSize: "1.6rem", marginBottom: 2 }}>Your shortlist</h1>
        <p className="muted" style={{ margin: 0 }}>Only you can see this list and your notes. Tick up to 3 homes to compare.</p>
      </div>
      {homes.length ? (
        <ShortlistClient homes={JSON.parse(JSON.stringify(homes))} />
      ) : (
        <div className="card empty">
          <h3>Nothing saved yet</h3>
          <p className="muted">Tap the heart on any home to keep it here. Compare your favourites side by side.</p>
          <Link href="/rent" className="btn btn-primary">Find homes</Link>
        </div>
      )}
    </div>
  );
}
