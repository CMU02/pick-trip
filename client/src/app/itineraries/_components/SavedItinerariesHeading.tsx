"use client";

import { PageHeading } from "@/components/PageHeading";
import { useAuth } from "@/hooks/useAuth";

// 목록은 로그인한 회원별로 이 브라우저에만 남는다. 비회원에게는 보일 일정이 없어
// 설명을 빼고, 세션을 확인하는 동안에는 CSS(.member-only)가 비회원에게 감춘다.
export function SavedItinerariesHeading() {
  const { status } = useAuth();

  return (
    <PageHeading
      title="저장한 일정"
      description={
        status !== "unauthenticated" && (
          <span className={status === "loading" ? "member-only" : undefined}>
            이 브라우저에서 저장한 일정이에요. 다른 기기에서는 보이지 않아요.
          </span>
        )
      }
    />
  );
}
