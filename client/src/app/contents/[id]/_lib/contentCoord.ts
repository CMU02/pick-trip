import { isValidKoreaCoord } from "@/lib/geo";
import type { ContentDetail } from "@/types/content";

// 좌표로 하는 것(지도, 길찾기, 가까운 곳)을 보일지 판정한다. 서버의 page.tsx와 브라우저의
// 화면이 같은 조건을 써야 하고, "use client" 모듈의 함수는 서버가 부를 수 없어 따로 둔다.
export function hasContentCoord(
  content: Pick<ContentDetail, "latitude" | "longitude">,
): boolean {
  return isValidKoreaCoord(content.latitude, content.longitude);
}
