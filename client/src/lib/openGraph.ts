import type { Metadata } from "next";

// openGraph는 세그먼트끼리 얕게 병합되어 page에서 다시 적으면 통째로 바뀌므로,
// 루트 layout과 첫 화면이 함께 쓰는 값을 모아 둔다. title/description은 일부러
// 비워 둔다. 비워 두면 각 페이지의 최종 title/description을 og:title,
// og:description으로 그대로 물려받는다.
export const OPEN_GRAPH = {
  type: "website",
  siteName: "PickTrip",
  locale: "ko_KR",
  images: [{ url: "/og-image.png", width: 1200, height: 630, alt: "PickTrip" }],
} satisfies Metadata["openGraph"];
