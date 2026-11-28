import "../capture.css";

// Admin pages share the owner-tool styles (lists, the listing score, progress steps); renter pages don't load them.
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return children;
}
