import type { MetadataRoute } from "next";

// Public homes may be indexed; private areas (accounts, owner tools, admin, chats, APIs) may not.
export default function robots(): MetadataRoute.Robots {
  const base = process.env.PUBLIC_URL || "http://localhost:3000";
  return {
    rules: [{ userAgent: "*", allow: ["/", "/rent", "/listing/", "/how-to-shoot", "/3d"], disallow: ["/admin", "/owner", "/account", "/inbox", "/visits", "/shortlist", "/me", "/api/", "/login", "/dev/", "/team"] }],
    sitemap: `${base}/sitemap.xml`,
  };
}
