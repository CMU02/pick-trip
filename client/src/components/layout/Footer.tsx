"use client";

import Image from "next/image";
import Link from "next/link";
import { useRef } from "react";

import { AiConsentSection } from "@/components/AiConsentSection";
import { FOCUS_CLASS } from "@/components/surfaceStyles";
import { Icon } from "@/components/ui/icon";
import { useRoutePathname } from "@/hooks/useRoutePathname";
import { regionPath } from "@/lib/regionPages";
import { regionNames } from "@/lib/regions";
import { CONTACT_EMAIL } from "@/lib/site";
import { cn } from "@/lib/utils";
import { REGION_LABELS, REGIONS } from "@/types/region";

const SITE_NAV = [
  { href: "/", label: "홈" },
  { href: "/explore", label: "콘텐츠 탐색" },
  { href: "/basket", label: "AI 일정 만들기" },
  // 로그인이 필요한 페이지지만, 비로그인 상태에서 눌리면 기존 가드가
  // 로그인으로 보내주므로 푸터에서 따로 감추지 않는다.
  { href: "/itineraries", label: "저장한 일정" },
  { href: "/favorites", label: "찜한 콘텐츠" },
] as const;

// 콘텐츠 정보 오류 신고는 구글 폼 URL이 정해지면 아래 항목을 추가한다.
// 신고가 쌓이면 자체 /report 페이지로 옮긴다.
// { href: "https://forms.gle/…", label: "콘텐츠 정보 오류 신고", external: true }
const SUPPORT_NAV = [
  { href: "/faq", label: "자주 묻는 질문", external: false },
  {
    href: `mailto:${CONTACT_EMAIL}`,
    label: "서비스 문의",
    external: true,
  },
] as const;

const LEGAL_NAV = [
  { href: "/terms", label: "이용약관", strong: false },
  // 개인정보처리방침은 고지 의무가 있는 문서라 나머지 링크보다 눈에 띄게 둔다.
  { href: "/privacy", label: "개인정보처리방침", strong: true },
  // 스토어 심사에서 요구하는 계정 삭제 안내 URL이라 공개 위치에 링크를 둔다.
  { href: "/account-deletion", label: "계정 삭제 안내", strong: false },
] as const;

// 지역이 늘면 앞의 몇 곳만 두고 나머지는 탐색에서 고르게 한다.
const MAX_FOOTER_REGIONS = 6;
const FOOTER_REGIONS = REGIONS.slice(0, MAX_FOOTER_REGIONS);

const COLUMN_TITLE_CLASS = "text-[13px] font-semibold";
const NAV_LINK_CLASS =
  "inline-flex items-center text-[13px] text-muted-foreground transition-colors hover:text-foreground max-md:min-h-11";

export function Footer() {
  const legalRef = useRef<HTMLElement>(null);
  // 첫 화면은 헤더와 본문이 다른 화면보다 넓다(Header, landing.module.css).
  const widthClass =
    useRoutePathname() === "/" ? "max-w-[1264px]" : "max-w-[1104px]";

  // 지도 옆의 좁은 열에도 놓이므로 배치는 화면이 아니라 놓인 너비로 정한다. 누르는 크기는
  // 화면을 따른다.
  // 휴대폰에서는 화면을 다 채울 만큼 길다. 스크롤의 기준이 되면 위에서 목록이 늘 때마다 화면이
  // 따라 내려가, 늘어난 것은 보이지 않고 목록의 끝이 계속 가까워 남은 장소를 모두 받는다.
  return (
    <footer className="@container border-t border-border bg-sidebar [overflow-anchor:none]">
      <div
        className={cn(
          "mx-auto grid grid-cols-2 gap-8 px-4 pt-12 pb-8 @min-[768px]:px-8 @min-[640px]:grid-cols-[1.55fr_0.9fr_0.9fr_1.05fr]",
          widthClass,
        )}
      >
        <div className="@max-[640px]:col-span-2">
          <Image
            src="/wordmark.png"
            alt="PickTrip"
            width={350}
            height={102}
            className="-ml-1.5 h-7 w-auto"
          />
          <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
            {regionNames("·")}의 여행 콘텐츠와
            <br />
            AI 맞춤 일정을 제공해요.
          </p>
        </div>

        <div>
          <p className={COLUMN_TITLE_CLASS}>서비스</p>
          <ul className="mt-3 flex flex-col md:gap-3">
            {SITE_NAV.map((item) => (
              <li key={item.href}>
                <Link href={item.href} className={NAV_LINK_CLASS}>
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <p className={COLUMN_TITLE_CLASS}>지역</p>
          <ul className="mt-3 flex flex-col md:gap-3">
            {FOOTER_REGIONS.map((region) => (
              <li key={region}>
                <Link href={regionPath(region)} className={NAV_LINK_CLASS}>
                  {REGION_LABELS[region]}
                </Link>
              </li>
            ))}
            {REGIONS.length > MAX_FOOTER_REGIONS && (
              <li>
                <Link href="/explore" className={NAV_LINK_CLASS}>
                  모든 지역
                </Link>
              </li>
            )}
          </ul>
        </div>

        {/* 연락처 블록 때문에 다른 세 열보다 세로로 길다. 의도된 것. */}
        <div className="@max-[640px]:col-span-2">
          <p className={COLUMN_TITLE_CLASS}>문의 · 지원</p>
          <ul className="mt-3 flex flex-col md:gap-3">
            {SUPPORT_NAV.map((item) =>
              item.external ? (
                <li key={item.href}>
                  <a
                    href={item.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={cn(
                      NAV_LINK_CLASS,
                      "inline-flex items-center gap-1",
                    )}
                  >
                    {item.label}
                    <Icon name="external-link" size={13} />
                  </a>
                </li>
              ) : (
                <li key={item.href}>
                  <Link href={item.href} className={NAV_LINK_CLASS}>
                    {item.label}
                  </Link>
                </li>
              ),
            )}
          </ul>

          <div className="mt-5 border-t border-border pt-4">
            <p className="text-[12px] text-muted-foreground">이메일</p>
            <a
              href={`mailto:${CONTACT_EMAIL}`}
              className="text-[13px] font-medium transition-colors hover:text-primary"
            >
              {CONTACT_EMAIL}
            </a>
            <p className="mt-2 text-[12px] leading-[1.6] text-muted-foreground">
              평일 09:00 – 18:00 응답
              <br />
              (주말·공휴일 제외)
            </p>
          </div>
        </div>
      </div>

      <div className="border-t border-border py-4">
        <div
          className={cn(
            "mx-auto flex flex-col gap-3 px-4 @min-[768px]:px-8 @min-[640px]:flex-row @min-[640px]:items-center @min-[640px]:justify-between",
            widthClass,
          )}
        >
          <p className="text-xs text-muted-foreground">
            © 2026 PickTrip. All rights reserved.
          </p>
          <div className="flex flex-wrap items-center gap-x-4">
            <nav
              ref={legalRef}
              tabIndex={-1}
              aria-label="약관 및 정책"
              className="outline-none"
            >
              <ul className="flex items-center gap-4">
                {LEGAL_NAV.map((item) => (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      className={cn(
                        "inline-flex items-center text-xs transition-colors hover:text-foreground max-md:min-h-11",
                        item.strong
                          ? "font-semibold text-foreground"
                          : "text-muted-foreground",
                      )}
                    >
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
            {/* 비회원은 내 정보에 들어갈 수 없어, 어느 화면에서든 오는 푸터에서 거둔다. */}
            <AiConsentSection
              fallbackRef={legalRef}
              className={cn(
                FOCUS_CLASS,
                "min-h-6 rounded-sm text-xs text-muted-foreground transition-colors hover:text-foreground max-md:min-h-11 pointer-coarse:min-h-11",
              )}
            />
          </div>
        </div>
      </div>
    </footer>
  );
}
