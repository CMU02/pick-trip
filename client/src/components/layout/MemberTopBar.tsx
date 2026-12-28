import Image from "next/image";
import Link from "next/link";

import { MEMBER_HOME } from "@/lib/memberHint";

// 768px 미만의 로고 줄. 메뉴는 하단 탭이 맡는다. 높이는 globals.css의 --header-h와 같다.
export function MemberTopBar() {
  return (
    <header
      data-slot="member-top-bar"
      className="sticky top-0 z-30 flex h-[60px] flex-none items-center border-b border-border bg-background px-4 md:hidden"
    >
      <Link
        href={MEMBER_HOME}
        aria-label="PickTrip 홈"
        className="flex min-h-11 items-center rounded-md outline-none focus-visible:ring-2 focus-visible:ring-foreground"
      >
        <Image
          src="/wordmark.png"
          alt=""
          width={350}
          height={102}
          loading="eager"
          className="h-[26px] w-auto"
        />
      </Link>
    </header>
  );
}
