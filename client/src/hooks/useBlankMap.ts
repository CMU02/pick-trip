import { useLayoutEffect } from "react";

import { useMapStageStore } from "@/stores/mapStageStore";

/**
 * 저장한 일정이나 장소 상세에 지도로 보일 것이 없으면 지도 자리를 없앤다. 화면을 떠나면 되돌린다.
 */
export function useBlankMap(
  owner: "saved" | "trip" | "place",
  isBlank: boolean,
): void {
  // 빈 지도 자리가 한 번 보였다 사라지지 않게 그리기 전에 알린다.
  useLayoutEffect(() => {
    if (!isBlank) return;
    const { setBlank } = useMapStageStore.getState();
    setBlank(owner, true);
    return () => setBlank(owner, false);
  }, [owner, isBlank]);
}
