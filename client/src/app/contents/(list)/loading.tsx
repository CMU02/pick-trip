import { BrowseSkeleton } from "@/components/BrowseSkeleton";
import { PAGE_CLASS } from "@/components/PageHeading";

export default function ContentsLoading() {
  return (
    <main className={PAGE_CLASS}>
      <BrowseSkeleton />
    </main>
  );
}
