"use client";

import { Menu01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import Image from "next/image";
import Link from "next/link";

import { useSidebar } from "@/components/ui/sidebar";
import { MEMBER_HOME } from "@/lib/memberHint";

// 768px 미만에서 사이드바를 대신하는 줄. 높이는 globals.css의 --header-h와 같다.
export function MemberTopBar() {
  const { isMobileOpen, setIsMobileOpen, mobileTriggerRef } = useSidebar();

  return (
    <header className="theme-next sticky top-0 z-30 flex h-[60px] flex-none items-center gap-1.5 border-b border-border bg-background pr-4 pl-2 md:hidden">
      <button
        ref={mobileTriggerRef}
        type="button"
        aria-label="메뉴 열기"
        aria-haspopup="dialog"
        aria-expanded={isMobileOpen}
        onClick={() => setIsMobileOpen(true)}
        className="flex size-11 items-center justify-center rounded-md outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-foreground"
      >
        <HugeiconsIcon icon={Menu01Icon} size={20} strokeWidth={2} />
      </button>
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
