import type { MetadataRoute } from "next";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

// Live homes (not hidden while reports are checked) and the locality search pages, for search engines.
export default function sitemap(): MetadataRoute.Sitemap {
  const base = process.env.PUBLIC_URL || "http://localhost:3000";
  const homes = db().prepare("SELECT id, updated_at FROM listings WHERE status = 'live' AND under_review = 0 ORDER BY id").all() as { id: number; updated_at: string }[];
  const localities = db().prepare("SELECT slug FROM localities ORDER BY name").all() as { slug: string }[];
  return [
    { url: `${base}/`, changeFrequency: "daily", priority: 1 },
    { url: `${base}/rent`, changeFrequency: "hourly", priority: 0.9 },
    { url: `${base}/how-to-shoot`, changeFrequency: "monthly", priority: 0.6 },
    { url: `${base}/3d`, changeFrequency: "weekly", priority: 0.6 },
    ...localities.map((l) => ({ url: `${base}/rent?locality=${l.slug}`, changeFrequency: "daily" as const, priority: 0.7 })),
    ...homes.map((h) => ({ url: `${base}/listing/${h.id}`, lastModified: h.updated_at, changeFrequency: "weekly" as const, priority: 0.8 })),
  ];
}
