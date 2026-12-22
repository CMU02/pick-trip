import type { ItineraryGenerateRequest } from "@/types/itinerary";

// 일정 화면이 resume=1로 열리면 이 옵션으로 바로 생성한다. 로그인 왕복은 전체
// 페이지 이동이라 메모리에 둘 수 없어 sessionStorage에 남긴다.
export const PENDING_GENERATE_OPTIONS_KEY =
  "pick-trip:pending-generate-options";

export function savePendingGenerateOptions(options: ItineraryGenerateRequest) {
  try {
    sessionStorage.setItem(
      PENDING_GENERATE_OPTIONS_KEY,
      JSON.stringify(options),
    );
  } catch {
    // 저장이 막힌 환경(프라이빗 모드 등)이면 일정 화면이 기본 옵션으로 만든다.
  }
}
