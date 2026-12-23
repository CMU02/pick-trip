"use client";

import { useQueries } from "@tanstack/react-query";

import { getContentById } from "@/services/contentService";
import type { ContentCategory } from "@/types/content";
import type { Day } from "@/types/itinerary";

export interface ItemPlace {
  imageUrl: string | null;
  category?: ContentCategory;
}

/** contentId → 시간표에 넣을 사진과 분류. */
export type ItemPlaces = Partial<Record<string, ItemPlace>>;

// 일정 응답에는 사진과 분류가 없어 콘텐츠 상세에서 가져온다. 지도 좌표를 푸는
// useContentCoordinates와 캐시 키가 같아, 지도를 새로 푸는 화면에서는 요청이
// 늘지 않는다. 이미 풀어 둔 값(공유 화면)을 받으면 조회하지 않는다.
export function useItemPlaces(
  day: Day | undefined,
  resolved?: ItemPlaces,
): ItemPlaces {
  const ids = resolved
    ? []
    : [...new Set(day?.items.map((item) => item.contentId))];
  const queries = useQueries({
    queries: ids.map((id) => ({
      queryKey: ["content-detail", id] as const,
      queryFn: () => getContentById(id),
      staleTime: 1000 * 60 * 30,
      gcTime: 1000 * 60 * 60,
      retry: 1,
    })),
  });

  return (
    resolved ??
    Object.fromEntries(ids.map((id, i) => [id, queries[i]?.data ?? undefined]))
  );
}
