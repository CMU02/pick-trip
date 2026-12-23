import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { AppShell } from "@/components/layout/AppShell";
import { Footer } from "@/components/layout/Footer";
import { Header } from "@/components/layout/Header";
import { PRE_PAINT_SCRIPT } from "@/lib/memberHint";
import { regionNames } from "@/lib/regions";
import { SITE_URL } from "@/lib/site";
import { cn } from "@/lib/utils";
import { Providers } from "./providers";

// Paperlogy는 Thin(100)~Black(900) 9개 굵기를 제공하지만, 여기 등록한 굵기는
// 전 라우트에서 무조건 preload되므로 화면에서 실제로 쓰는 Regular(400)~
// ExtraBold(800) 5종만 개별 파일로 등록한다. 사용 중인 굵기 유틸리티마다 실제
// 폰트 파일이 매핑되므로 브라우저가 페이크 볼드를 합성하지 않는다. 제외한
// 100/200/300/900을 다시 쓰려면 해당 파일과 항목을 함께 되살려야 한다.
// 남긴 5종은 서버 압축 설정에 기대지 않도록 자체 압축 포맷인 WOFF2로
// 재인코딩해 두었다.
const paperlogy = localFont({
  src: [
    { path: "./fonts/paperlogy/Paperlogy-4Regular.woff2", weight: "400" },
    { path: "./fonts/paperlogy/Paperlogy-5Medium.woff2", weight: "500" },
    { path: "./fonts/paperlogy/Paperlogy-6SemiBold.woff2", weight: "600" },
    { path: "./fonts/paperlogy/Paperlogy-7Bold.woff2", weight: "700" },
    { path: "./fonts/paperlogy/Paperlogy-8ExtraBold.woff2", weight: "800" },
  ],
  variable: "--font-sans",
  display: "swap",
});

export const metadata: Metadata = {
  // OG/Twitter 이미지처럼 절대 URL이 필요한 필드가 상대 경로로 선언될 수 있게
  // 기준 origin을 지정한다. 없으면 배포 환경에서 localhost로 대체된다.
  metadataBase: new URL(SITE_URL),
  title: {
    default: `PickTrip | ${regionNames("·")} 여행 콘텐츠와 AI 일정`,
    // 하위 라우트가 title을 문자열로 선언하면 뒤에 브랜드가 붙는다.
    // (루트 layout과 같은 세그먼트인 app/page.tsx에는 적용되지 않는다)
    template: "%s | PickTrip",
  },
  description: `${regionNames()}의 여행 콘텐츠와 AI 맞춤 일정을 제공하는 PickTrip`,
  openGraph: {
    type: "website",
    siteName: "PickTrip",
    locale: "ko_KR",
    // "./"는 현재 경로로 해석되므로 페이지마다 og:url이 자기 주소를 가리킨다.
    url: "./",
    // title/description은 일부러 비워 둔다. 비워 두면 각 페이지의 최종
    // title/description을 og:title, og:description으로 그대로 물려받는다.
    images: [
      { url: "/og-image.png", width: 1200, height: 630, alt: "PickTrip" },
    ],
  },
  // title/description/images는 위 openGraph 값에서 자동으로 채워진다.
  twitter: { card: "summary_large_image" },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="ko"
      // 아래 스크립트가 하이드레이션 전에 data-member와 data-sidebar를 붙인다.
      suppressHydrationWarning
      className={cn("h-full", "antialiased", "font-sans", paperlogy.variable)}
    >
      <head>
        {/* 로그인한 사용자에게 비로그인 화면이 잠깐 보이지 않게, 첫 그리기 전에
            화면 틀을 고른다. 내용은 고정 문자열이라 외부 입력이 섞이지 않는다. */}
        <script
          // biome-ignore lint/security/noDangerouslySetInnerHtml: 첫 그리기 전에 실행하려면 인라인이어야 한다
          dangerouslySetInnerHTML={{ __html: PRE_PAINT_SCRIPT }}
        />
      </head>
      <body className="min-h-full flex flex-col">
        <Providers>
          <AppShell header={<Header />} footer={<Footer />}>
            {children}
          </AppShell>
        </Providers>
      </body>
    </html>
  );
}
