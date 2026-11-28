import { AdminForbidden } from "@/components/AdminForbidden";

export const metadata = { title: "No access" };

// Shown with HTTP 403 when someone opens a page their account isn't allowed to see (forbidden() in lib/auth.ts).
export default function Forbidden() {
  return <AdminForbidden />;
}
