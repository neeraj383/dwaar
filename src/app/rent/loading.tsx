import { SkeletonGrid, SkeletonPage } from "@/components/Skeleton";

// Shown at once while search results load.
export default function Loading() {
  return (
    <SkeletonPage>
      <div className="sk sk-bar" aria-hidden="true" />
      <div className="sk sk-line" style={{ width: 220, height: 22, margin: "20px 0 16px" }} aria-hidden="true" />
      <SkeletonGrid count={6} />
    </SkeletonPage>
  );
}
