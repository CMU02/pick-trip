import { BrowseSkeleton } from "@/components/BrowseSkeleton";
import { PAGE_CLASS } from "@/components/PageHeading";

export default function ForYouLoading() {
  return (
    <main className={PAGE_CLASS}>
      {/* 회원만 보는 화면이라 비회원에게는 CSS가 감춘다. */}
      <div className="member-only">
        <BrowseSkeleton />
      </div>
    </main>
  );
}
