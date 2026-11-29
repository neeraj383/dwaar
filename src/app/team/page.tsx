import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { teamLoginEnabled } from "@/lib/teamLogin";
import { TeamLoginForm } from "./TeamLoginForm";

export const metadata: Metadata = { title: "Team login", robots: { index: false } };
export const dynamic = "force-dynamic";

// The team login page (Part 35), linked from the footer. Shows 404 when the team login isn't set up on this site.
export default function TeamLoginPage() {
  if (!teamLoginEnabled()) notFound();
  return (
    <div className="wrap page">
      <div className="narrow card card-pad stack">
        <h1 style={{ fontSize: "1.6rem", margin: 0 }}>Team login</h1>
        <p className="muted small" style={{ margin: 0 }}>For our team: review every home, see its 3D rooms and floor plan, and approve them.</p>
        <TeamLoginForm />
      </div>
    </div>
  );
}
