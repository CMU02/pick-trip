"use client";

import {
  ArrowLeft01Icon,
  ArrowRight01Icon,
  Copy01Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useState } from "react";
import { FavoriteIcon } from "@/components/FavoriteIcon";
import { PAGE_CLASS } from "@/components/PageHeading";
import {
  CARD_CLASS,
  CARD_HEAD_CLASS,
  FOCUS_CLASS,
  SMALL_BUTTON_CLASS,
} from "@/components/surfaceStyles";
import { Button } from "@/components/ui/button";
import { useBasket } from "@/hooks/useBasket";
import { useFavoriteHeart } from "@/hooks/useFavoriteHeart";
import { useRecentViews } from "@/hooks/useRecentViews";
import { splitBrLines } from "@/lib/content";
import { isServiceRegion, regionPath } from "@/lib/regionPages";
import { cn } from "@/lib/utils";
import {
  CATEGORY_LABELS,
  type ContentDetail,
  type VisitorStats,
} from "@/types/content";
import { REGION_LABELS } from "@/types/region";
import { hasContentCoord } from "../_lib/contentCoord";
import { ContentGallery } from "./ContentGallery";
import { ContentMap } from "./ContentMap";
import { ContentSummary } from "./ContentSummary";
import { NearbyContents } from "./NearbyContents";
import { ShareButton } from "./ShareButton";

interface ContentDetailViewProps {
  content: ContentDetail;
  backHref?: string;
  // 상세 진입 경로(?from=). 근처 콘텐츠 카드 링크에 그대로 이어 붙인다.
  fromParam?: string;
  // 같은 지역의 다른 콘텐츠. 링크가 서버 HTML에 들어가도록 page.tsx가 만들어 넘긴다.
  moreContents?: ReactNode;
}

interface InfoRowProps {
  label: string;
  value: string | null;
}

// 값이 없는 필드는 숨기지 않고 "정보 없음"으로 표시한다. 운영시간·휴무일 원문에
// <br> 태그가 섞여 오면 실제 줄바꿈으로 나눠 여러 줄로 보여준다.
function InfoRow({ label, value }: InfoRowProps) {
  const lines = value ? splitBrLines(value) : [];

  return (
    <div className="flex items-start justify-between gap-4 py-3">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd
        className={cn(
          "min-w-0 text-right [overflow-wrap:anywhere]",
          lines.length > 0 ? "font-medium" : "text-muted-foreground",
        )}
      >
        {lines.length === 0
          ? "정보 없음"
          : lines.map((line) => (
              <span key={line} className="block">
                {line}
              </span>
            ))}
      </dd>
    </div>
  );
}

// 방문자수는 지역(시군구) 단위 근삿값이라 값 옆에 늘 그 사실과 출처를 적는다.
// 자체 지표는 방문자수가 아니라 바구니에 담긴 횟수다(lib/content 참고).
function VisitorStatsBlock({
  stats,
  regionLabel,
}: {
  stats: VisitorStats;
  regionLabel: string;
}) {
  const isSelfProxy = stats.source === "PickTrip 내부 지표";
  const total = stats.totalVisitors.toLocaleString("ko-KR");
  const figures = isSelfProxy
    ? [{ label: "관심도", value: `여행 일정에 ${total}번 담김` }]
    : [
        { label: `${regionLabel} 방문자`, value: `${total}명` },
        ...(stats.dailyAverageVisitors === null
          ? []
          : [
              {
                label: "하루 평균",
                value: `${stats.dailyAverageVisitors.toLocaleString("ko-KR")}명`,
              },
            ]),
      ];

  return (
    <div className="border-t border-border px-5 py-5 @sm:px-6">
      <dl className="flex flex-wrap gap-x-9 gap-y-3">
        {figures.map((figure) => (
          <div key={figure.label}>
            <dt className="text-[13px] leading-5 text-muted-foreground">
              {figure.label}
            </dt>
            <dd className="text-xl leading-7 font-semibold tracking-[-0.02em] tabular-nums">
              {figure.value}
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-xs leading-[18px] text-muted-foreground">
        {isSelfProxy
          ? `${stats.source}, ${stats.baseDate} 기준`
          : `${stats.period ? `${stats.period} 누적, ` : ""}${regionLabel} 기준 근삿값. ${stats.source}`}
      </p>
    </div>
  );
}

const CRUMB_LINK_CLASS = cn(
  "flex min-h-8 flex-none items-center justify-center rounded-sm hover:text-foreground max-md:min-h-11 max-md:min-w-11",
  FOCUS_CLASS,
);

export function ContentDetailView({
  content,
  backHref,
  fromParam,
  moreContents,
}: ContentDetailViewProps) {
  const router = useRouter();
  const { items, add, remove } = useBasket();
  const {
    active: favorited,
    toggle: toggleFavorite,
    pending: favoritePending,
  } = useFavoriteHeart(content);
  const { addView } = useRecentViews();
  const inBasket = items.some((i) => i.content.id === content.id);
  const [addressCopied, setAddressCopied] = useState(false);

  // "목록으로"는 항상 직전 화면으로 되돌린다(router.back). 목록에서 카테고리·
  // 검색어로 걸러 보던 사용자가 그 상태 그대로 돌아오도록. 새 탭·공유 링크처럼
  // 앱 내 히스토리가 없을 때만 목록 경로(backHref, 기본 /contents)로 이동한다.
  function handleBack() {
    if (typeof window !== "undefined" && window.history.length > 1) {
      router.back();
    } else {
      router.push(backHref ?? "/contents");
    }
  }

  // 콘텐츠 상세 진입 시(/contents, /explore 어느 경로든) 최근 본 콘텐츠로 기록한다.
  useEffect(() => {
    addView(content);
  }, [content, addView]);

  async function handleCopyAddress() {
    try {
      await navigator.clipboard.writeText(content.address);
      setAddressCopied(true);
      // 토스트 도입 전 임시 — 버튼 라벨을 2초간 "복사됨"으로.
      setTimeout(() => setAddressCopied(false), 2000);
    } catch {
      // 클립보드 접근이 막혀 있으면 조용히 무시한다.
    }
  }

  function handleKakaoDirections() {
    const url = `https://map.kakao.com/link/to/${encodeURIComponent(
      content.name,
    )},${content.latitude},${content.longitude}`;
    window.open(url, "_blank", "noopener,noreferrer");
  }

  const allImages = [
    ...(content.imageUrl ? [content.imageUrl] : []),
    ...content.imageUrls,
  ];

  const hasCoord = hasContentCoord(content);
  const regionLabel = REGION_LABELS[content.region];

  const parkingText =
    content.parking === null ? null : content.parking ? "가능" : "불가능";

  const reservationText =
    content.reservationRequired === null
      ? null
      : content.reservationRequired
        ? "필요"
        : "불필요";

  const rows: InfoRowProps[] = [
    { label: "운영 시간", value: content.operatingHours },
    { label: "휴무일", value: content.closedDay },
    { label: "주차", value: parkingText },
    { label: "예상 체류 시간", value: content.stayDuration },
    { label: "예약", value: reservationText },
    // 백엔드가 내려주는 원본 값(TourAPI 등)과 무관하게, 실제 데이터 제공처인
    // 한국관광공사로 표시를 통일한다.
    ...(content.dataSource
      ? [{ label: "데이터 출처", value: "한국관광공사" }]
      : []),
  ];

  const crumbArrow = (
    <HugeiconsIcon
      icon={ArrowRight01Icon}
      size={14}
      strokeWidth={2}
      className="flex-none"
      aria-hidden="true"
    />
  );

  return (
    <main className={PAGE_CLASS}>
      <div className="flex items-center gap-3">
        <button
          type="button"
          aria-label="목록으로"
          title="목록으로"
          onClick={handleBack}
          className={cn(SMALL_BUTTON_CLASS, "w-8 px-0 max-md:w-11")}
        >
          <HugeiconsIcon icon={ArrowLeft01Icon} size={16} strokeWidth={2} />
        </button>
        <nav aria-label="현재 위치" className="min-w-0">
          <ol className="flex items-center gap-1.5 text-muted-foreground text-sm">
            <li className="flex flex-none items-center gap-1.5">
              <Link href="/explore" className={CRUMB_LINK_CLASS}>
                탐색
              </Link>
              {crumbArrow}
            </li>
            {isServiceRegion(content.region) && (
              <li className="flex flex-none items-center gap-1.5">
                <Link
                  href={regionPath(content.region)}
                  className={CRUMB_LINK_CLASS}
                >
                  {regionLabel}
                </Link>
                {crumbArrow}
              </li>
            )}
            <li
              aria-current="page"
              className="min-w-0 truncate text-foreground"
            >
              {content.name}
            </li>
          </ol>
        </nav>
      </div>

      <div className="mt-4 flex flex-col gap-4 md:flex-row md:items-center md:justify-between md:gap-6">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          <h1 className="min-w-0 text-[26px] leading-8 font-semibold tracking-[-0.025em] md:text-[30px] md:leading-9">
            {content.name}
          </h1>
          {content.category && (
            <span className="rounded-full bg-muted px-2 text-xs leading-[22px] font-medium">
              {CATEGORY_LABELS[content.category]}
            </span>
          )}
        </div>
        <div className="flex flex-none gap-2">
          <Button
            variant="outline"
            size="icon"
            aria-label={favorited ? "찜 해제" : "찜하기"}
            aria-pressed={favorited}
            onClick={toggleFavorite}
            disabled={favoritePending}
          >
            <FavoriteIcon active={favorited} />
          </Button>
          <ShareButton title={content.name} />
          <Button
            variant={inBasket ? "secondary" : "default"}
            aria-pressed={inBasket}
            className="min-w-37 flex-1 md:flex-none"
            onClick={() => (inBasket ? remove(content.id) : add(content))}
          >
            {inBasket ? "담았어요" : "바구니에 담기"}
          </Button>
        </div>
      </div>

      {/* 좁은 화면에서 읽는 순서와 초점 순서가 같도록 DOM 순서대로 쌓는다. 넓은
          화면의 두 열은 grid 위치로만 만든다. */}
      <div className="mt-6 flex flex-col gap-6 md:mt-7 lg:grid lg:grid-cols-[minmax(0,1fr)_348px] lg:grid-rows-[auto_1fr] lg:items-start lg:gap-8">
        <div className="flex min-w-0 flex-col gap-6 lg:col-start-1 lg:row-start-1 lg:gap-8">
          <ContentGallery
            key={content.id}
            images={allImages}
            name={content.name}
            category={content.category}
          />

          {content.summary && (
            <ContentSummary
              key={`summary-${content.id}`}
              text={content.summary}
            />
          )}
        </div>

        {/* 감싸개를 열 높이만큼 늘여야 안쪽의 sticky가 움직인다. 화면이 낮으면
            아랫부분에 닿을 수 없어 붙이지 않는다. */}
        <div className="lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:self-stretch">
          <div className="flex flex-col gap-6 lg:[@media(min-height:960px)]:sticky lg:[@media(min-height:960px)]:top-[calc(var(--header-h)+20px)]">
            <section className={cn(CARD_CLASS, "@container")}>
              <h2 className="px-5 pt-5 text-base font-semibold @sm:px-6">
                이용 정보
              </h2>
              <dl className="divide-y divide-border px-5 pt-1 pb-2 text-sm @sm:px-6">
                {rows.map((row) => (
                  <InfoRow key={row.label} {...row} />
                ))}
              </dl>
            </section>

            <section className={cn(CARD_CLASS, "@container")}>
              <div className={CARD_HEAD_CLASS}>
                <div className="min-w-0 flex-1">
                  <h2 className="text-base font-semibold">위치</h2>
                  <p className="text-muted-foreground text-sm">
                    {content.address}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleCopyAddress}
                  className={SMALL_BUTTON_CLASS}
                >
                  <HugeiconsIcon icon={Copy01Icon} size={14} strokeWidth={2} />
                  {addressCopied ? "복사됨" : "주소 복사"}
                </button>
              </div>

              <div className="border-t border-border">
                {hasCoord ? (
                  <ContentMap
                    latitude={content.latitude}
                    longitude={content.longitude}
                    name={content.name}
                  />
                ) : (
                  <p className="bg-muted px-6 py-10 text-center text-[13px] text-muted-foreground">
                    이 콘텐츠에는 위치 좌표가 없어요. 주소로 검색해 주세요.
                  </p>
                )}
              </div>

              {hasCoord && (
                <div className="border-t border-border px-5 py-3 @sm:px-6">
                  <Button
                    variant="outline"
                    className="w-full"
                    onClick={handleKakaoDirections}
                  >
                    카카오맵 길찾기
                  </Button>
                </div>
              )}

              {content.visitorStats && (
                <VisitorStatsBlock
                  stats={content.visitorStats}
                  regionLabel={regionLabel}
                />
              )}
            </section>
          </div>
        </div>

        {/* 둘 다 없으면 빈 칸의 간격이 남지 않게 감춘다. */}
        <div className="flex min-w-0 flex-col gap-6 empty:hidden lg:col-start-1 lg:row-start-2 lg:gap-8">
          {/* 좌표 기반 조회라 원본에 좌표가 있을 때만. 근처에 결과가 없거나
              조회가 실패하면 컴포넌트가 스스로 아무것도 렌더하지 않는다. */}
          {hasCoord && (
            <NearbyContents
              contentId={content.id}
              contentName={content.name}
              fromParam={fromParam}
            />
          )}
          {moreContents}
        </div>
      </div>
    </main>
  );
}
