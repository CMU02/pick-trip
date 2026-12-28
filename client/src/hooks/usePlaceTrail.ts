import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef } from "react";

import { MEMBER_HOME } from "@/lib/memberHint";
import { trailOrigin, usePlaceTrailStore } from "@/stores/placeTrailStore";

const EXPLORE = "/explore";
const LABELS: Record<string, string> = {
  [EXPLORE]: "탐색으로",
  [MEMBER_HOME]: "홈으로",
  "/basket": "바구니로",
  "/chat": "대화로",
  "/chat/history": "대화로",
};

/** AppShell이 한 번만 부른다. 주소가 바뀔 때마다 상세까지 온 길을 적는다. */
export function useTrackPlaceTrail(pathname: string): void {
  const poppedRef = useRef<string | null>(null);

  useEffect(() => {
    const handlePopState = () => {
      const { entries, cursor } = usePlaceTrailStore.getState();
      const { pathname } = window.location;
      // 조건만 바뀐 뒤로 가기는 자취를 옮기지 않는다. 남겨 두면 다음 이동을 잘못 읽는다.
      poppedRef.current = pathname === entries[cursor] ? null : pathname;
    };
    // Next가 이 알림을 듣고 바로 화면을 바꿀 수 있어 그보다 먼저 듣는다.
    window.addEventListener("popstate", handlePopState, true);
    return () => window.removeEventListener("popstate", handlePopState, true);
  }, []);

  // 돌아갈 곳의 이름이 한 번 바뀌어 보이지 않게 그리기 전에 적는다.
  useLayoutEffect(() => {
    const isPop = poppedRef.current === pathname;
    poppedRef.current = null;
    usePlaceTrailStore.getState().enter(pathname, isPop);
  }, [pathname]);
}

/** 장소 상세에서 돌아갈 곳. 가까운 곳을 이어서 열었어도 처음 화면으로 한 번에 간다. */
export function usePlaceTrail(): { label: string; goBack(): void } {
  const router = useRouter();
  // 객체를 그대로 고르면 매번 새것이라 끝없이 다시 그린다.
  const origin = usePlaceTrailStore((s) => trailOrigin(s)?.pathname ?? EXPLORE);

  function goBack() {
    const from = trailOrigin(usePlaceTrailStore.getState());
    // 새로 여는 것과 달리 그 화면의 조건과 스크롤이 그대로 돌아온다.
    if (from) window.history.go(-from.steps);
    else router.push(EXPLORE);
  }

  return { label: LABELS[origin] ?? "뒤로", goBack };
}
