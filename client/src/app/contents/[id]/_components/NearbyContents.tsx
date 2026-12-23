"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";

import { ContentImage } from "@/components/ContentImage";
import {
  CARD_CLASS,
  CARD_HEAD_CLASS,
  FOCUS_CLASS,
  SMALL_BUTTON_CLASS,
} from "@/components/surfaceStyles";
import { useBasket } from "@/hooks/useBasket";
import { cn } from "@/lib/utils";
import { getNearbyContents } from "@/services/contentService";
import {
  CATEGORY_LABELS,
  type Content,
  type NearbyContent,
} from "@/types/content";

interface NearbyContentsProps {
  contentId: string;
  // 거리의 기준이 어디인지 알려 주는 데 쓴다.
  contentName: string;
  // 상세 진입 경로(?from=). 근처 카드로 넘어갈 때도 같은 맥락을 유지한다.
  fromParam?: string;
}

// 왼쪽 열 맨 아래 3곳. 좌표 기반 조회라 원본 콘텐츠에 좌표가 있을 때만
// 부모가 마운트한다(좌표 없으면 서버가 404 CONTENT_LOCATION_UNKNOWN).
const NEARBY_SIZE = 3;

// 콘텐츠 동기화 배치가 주 1회라 넉넉히 잡아 같은 상세를 오가도 재요청하지 않는다.
const NEARBY_STALE_TIME = 60 * 60 * 1000;

function formatDistance(km: number): string {
  return km < 1 ? `${Math.round(km * 1000)}m` : `${km.toFixed(1)}km`;
}

// 도로 거리(ROAD)면 자동차 소요 시간과 도로 거리를 함께, 길찾기가 실패해
// 직선거리로 폴백한 경우(STRAIGHT)면 그 사실을 밝히며 거리를 보여준다.
function formatNearbyMeta(content: NearbyContent): string {
  if (
    content.distanceBasis === "ROAD" &&
    content.durationMinutes !== undefined
  ) {
    return `차로 약 ${content.durationMinutes}분 · ${formatDistance(content.distanceKm)}`;
  }
  return `직선거리 약 ${formatDistance(content.distanceKm)}`;
}

// 거리 설명은 항목마다 다를 수 있는 distanceBasis에 맞춘다.
function describeBasis(contentName: string, contents: NearbyContent[]) {
  if (contents.every((c) => c.distanceBasis === "STRAIGHT")) {
    return `${contentName}에서 직선으로 잰 거리예요`;
  }
  if (contents.every((c) => c.distanceBasis === "ROAD")) {
    return `${contentName}에서 차로 가는 거리예요`;
  }
  return `${contentName}에서 잰 거리예요`;
}

// 거리처럼 근처 조회에만 있는 값은 바구니에 남기지 않는다.
function toBasketContent({
  distanceKm,
  durationMinutes,
  distanceBasis,
  contentTypeId,
  ...content
}: NearbyContent): Content {
  return content;
}

export function NearbyContents({
  contentId,
  contentName,
  fromParam,
}: NearbyContentsProps) {
  const { items, add, remove } = useBasket();
  const { data } = useQuery({
    // "contents" 접두어를 피해 목록 캐시(로컬 스토리지 영속화)와 분리한다.
    queryKey: ["nearby-contents", contentId, NEARBY_SIZE],
    queryFn: () => getNearbyContents(contentId, { size: NEARBY_SIZE }),
    staleTime: NEARBY_STALE_TIME,
  });

  const contents = data?.contents ?? [];
  // 로딩 중이거나, 근처에 아무것도 없거나, 조회가 실패하면 섹션을 통째로 숨긴다.
  if (contents.length === 0) return null;

  const suffix = fromParam ? `?from=${encodeURIComponent(fromParam)}` : "";

  return (
    <section
      className={cn(
        CARD_CLASS,
        "@container min-w-0 lg:col-start-1 lg:row-start-2",
      )}
    >
      <div className={CARD_HEAD_CLASS}>
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold">같이 가기 좋은 근처 장소</h2>
          <p className="text-muted-foreground text-sm">
            {describeBasis(contentName, contents)}
          </p>
        </div>
      </div>
      <ul className="divide-y divide-border border-t border-border">
        {contents.map((content) => {
          const inBasket = items.some((i) => i.content.id === content.id);
          return (
            <li
              key={content.id}
              className="flex items-center gap-3 px-4 py-3.5 @sm:gap-4 @sm:px-5 @sm:py-4"
            >
              <Link
                href={`/contents/${content.id}${suffix}`}
                className={cn(
                  "group flex min-w-0 flex-1 items-center gap-3 rounded-md @sm:gap-4",
                  FOCUS_CLASS,
                )}
              >
                <span className="relative size-14 flex-none overflow-hidden rounded-md bg-muted">
                  <ContentImage
                    src={content.imageUrl}
                    alt=""
                    category={content.category}
                    size="sm"
                    sizes="56px"
                  />
                </span>
                <span className="min-w-0">
                  <span className="block font-medium text-sm group-hover:underline">
                    {content.name}
                  </span>
                  <span className="mt-0.5 block text-[13px] leading-[18px] text-muted-foreground">
                    {content.category
                      ? `${CATEGORY_LABELS[content.category]} · `
                      : ""}
                    {formatNearbyMeta(content)}
                  </span>
                </span>
              </Link>
              <button
                type="button"
                aria-pressed={inBasket}
                aria-label={`${content.name} ${inBasket ? "담았어요" : "담기"}`}
                onClick={() =>
                  inBasket ? remove(content.id) : add(toBasketContent(content))
                }
                className={cn(
                  SMALL_BUTTON_CLASS,
                  "w-19 px-0",
                  inBasket && "border-transparent bg-muted shadow-none",
                )}
              >
                {inBasket ? "담았어요" : "담기"}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
