// 공유 카드(og:image, og:url)·canonical·sitemap처럼 절대 URL이 필요한
// 메타데이터의 기준 origin. 배포 환경에서는 NEXT_PUBLIC_SITE_URL로 덮어쓴다.
export const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL ?? "https://www.pick-trip.app";

// 화면과 구조화 데이터에 보여 주는 문의 이메일. 주소는 여기서만 바꾼다.
export const CONTACT_EMAIL = "support@pick-trip.app";

// 검색에 노출할 정적 라우트. sitemap에 들어가며, 페이지마다 자기 주소를 가리키는
// canonical이 있어야 한다. 여기에 없는 정적 라우트는 모두 noindex를 내려준다.
// (src/app/searchIndexing.test.ts가 확인한다)
export const PUBLIC_PATHS = [
  "/",
  "/account-deletion",
  "/chat",
  "/explore",
  "/faq",
  "/privacy",
  "/terms",
];
