"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

import { BrowseSkeleton } from "@/components/BrowseSkeleton";
import { useAuth } from "@/hooks/useAuth";
import type { ContentQueryParams } from "@/hooks/useLoadMoreContents";
import type { Content } from "@/types/content";

import { ForYouGrid } from "./ForYouGrid";

interface ForYouClientProps {
  initialContents: Content[];
  initialTotal: number;
  queryParams: ContentQueryParams;
}

// 비로그인 직접 접근 가드. DashboardClient와 동일한 리다이렉트 패턴이다.
export function ForYouClient({
  initialContents,
  initialTotal,
  queryParams,
}: ForYouClientProps) {
  const { status, user } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (status === "unauthenticated") {
      router.replace("/");
    }
  }, [status, router]);

  if (status === "unauthenticated") return null;
  // 세션을 확인하는 동안의 자리표시. 비회원에게는 CSS(.member-only)가 감춘다.
  if (status === "loading") {
    return (
      <div className="member-only">
        <BrowseSkeleton />
      </div>
    );
  }

  return (
    <ForYouGrid
      nickname={user?.nickname}
      initialContents={initialContents}
      initialTotal={initialTotal}
      queryParams={queryParams}
    />
  );
}
