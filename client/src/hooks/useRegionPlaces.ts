"use client";

import { useInfiniteQuery } from "@tanstack/react-query";
import { useEffect } from "react";

import { CONTENT_LIST_STALE_TIME } from "@/hooks/useLoadMoreContents";
import { mergeUniqueContents } from "@/lib/content";
import { dateToKey } from "@/lib/date";
import { getContents } from "@/services/contentService";
import type { Content } from "@/types/content";
import type { Region } from "@/types/region";

// 서버가 한 번에 주는 최대 개수. 넘기면 20개로 되돌아간다.
const FETCH_SIZE = 40;

// 한 지역의 모든 장소. 지도에 바로 그리도록 받은 만큼 먼저 주고 끝까지 이어 받는다.
export function useRegionPlaces(region: Region): {
  places: Content[];
  isComplete: boolean;
  isError: boolean;
  retry(): void;
} {
  const query = useInfiniteQuery({
    queryKey: ["region-places", region],
    queryFn: ({ pageParam }) =>
      getContents({
        regions: [region],
        startDate: dateToKey(new Date()),
        nights: 0,
        page: pageParam,
        size: FETCH_SIZE,
      }),
    initialPageParam: 0,
    getNextPageParam: (lastPage, pages) => {
      const loaded = pages.reduce((sum, p) => sum + p.contents.length, 0);
      return lastPage.contents.length > 0 && loaded < lastPage.total
        ? pages.length
        : undefined;
    },
    staleTime: CONTENT_LIST_STALE_TIME,
  });
  const { data, hasNextPage, isFetching, isError, fetchNextPage } = query;

  // 답이 바로 오면 받는 중인 상태가 그려지지 않고 지나간다. 받은 장 수로도 다음을 알아챈다.
  const loadedPages = data?.pages.length ?? 0;
  const canFetchNext = hasNextPage && !isFetching && !isError;
  useEffect(() => {
    if (loadedPages > 0 && canFetchNext) void fetchNextPage();
  }, [loadedPages, canFetchNext, fetchNextPage]);

  const isComplete = data !== undefined && !hasNextPage;
  return {
    places: mergeUniqueContents(data?.pages.flatMap((p) => p.contents) ?? []),
    isComplete,
    // 다 받은 뒤 다시 확인하다 실패한 것은 알리지 않는다. 보여 줄 장소는 모두 있다.
    isError: isError && !isComplete,
    // 받은 데가 있으면 이어서, 없으면 처음부터 받는다.
    retry: () => void fetchNextPage(),
  };
}
