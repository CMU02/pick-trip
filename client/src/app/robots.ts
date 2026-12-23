import type { MetadataRoute } from "next";

import { SITE_URL } from "@/lib/site";

// 화면이 없는 서버 경계(OAuth 콜백, API 프록시)만 막는다.
//
// 로그인·개인화·공유 화면은 일부러 여기에 넣지 않는다. robots.txt로 막힌 URL은
// 크롤러가 본문을 읽지 못해 noindex 메타태그도 볼 수 없고, 외부 링크가 있으면
// URL만 색인될 수 있다. 공유 페이지는 링크 미리보기 스크래퍼까지 막힌다.
// 이런 화면의 검색 비노출은 각 page.tsx의 noindex로 처리한다.
const DISALLOWED_PATHS = ["/auth", "/api"];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: DISALLOWED_PATHS,
    },
    sitemap: new URL("/sitemap.xml", SITE_URL).toString(),
  };
}
