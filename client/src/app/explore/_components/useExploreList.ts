"use client";

import { useEffect, useState } from "react";

import { useLoadMoreContents } from "@/hooks/useLoadMoreContents";
import {
  CONTENT_PAGE_SIZE,
  filterContentsByIds,
  sortContentsByCategory,
} from "@/lib/content";
import type { Content } from "@/types/content";
import { REGIONS } from "@/types/region";

import type { ExploreFilter } from "./useExploreFilter";

/** 서버가 모든 지역으로 받아 둔 첫 묶음. */
export interface ExploreSeed {
  contents: Content[];
  total: number;
}

// 조건마다 몇 곳까지 펼쳤는지. 상세에 다녀와도 같은 높이로 그려야 브라우저가 스크롤을
// 되돌릴 수 있어, 화면이 사라져도 남긴다.
let revealedCounts: Record<string, number> = {};

function rememberCount(key: string, count: number): Record<string, number> {
  revealedCounts = { ...revealedCounts, [key]: count };
  return revealedCounts;
}

/** 조건에 맞는 곳을 받고, 거르고, 조금씩 펼친다. */
export function useExploreList(
  { region, categories, keyword, ids }: ExploreFilter,
  seed: ExploreSeed | null,
  startDate: string,
) {
  const queryParams = {
    regions: region ? [region] : [...REGIONS],
    startDate,
    nights: 0,
  };
  const firstPage = region ? null : seed;
  const {
    contents,
    hasMore,
    isLoading,
    isLoadingMore,
    canLoadMore,
    failedStep,
    loadMore,
    retry,
  } = useLoadMoreContents({
    queryKey: ["contents", queryParams, CONTENT_PAGE_SIZE],
    queryParams,
    initialContents: firstPage?.contents,
    initialTotal: firstPage?.total,
  });

  const query = keyword.trim().toLowerCase();
  const isSearching = query !== "" || ids.length > 0;
  const isFiltered = isSearching || categories.length > 0;

  const found = filterContentsByIds(contents, ids).filter(
    ({ name, address }) =>
      name.toLowerCase().includes(query) ||
      address.toLowerCase().includes(query),
  );
  const matched =
    categories.length === 0
      ? found
      : found.filter(
          ({ category }) =>
            category !== undefined && categories.includes(category),
        );
  // 종류를 여럿 고르면 뒤섞이지 않게 묶는다. 테마는 넘겨받은 순서를 지킨다.
  const places =
    categories.length > 1 && ids.length === 0
      ? sortContentsByCategory(matched)
      : matched;

  // 서버에는 종류와 검색어 조건이 없어 받은 것에서 골라낸다. 남은 곳까지 다 받아야
  // 결과를 아는데, 지역마다 수백 곳뿐이라 이어서 끝까지 받는다.
  useEffect(() => {
    if (isFiltered && canLoadMore) loadMore();
  }, [isFiltered, canLoadMore, loadMore]);

  const [counts, setCounts] = useState(revealedCounts);
  const key = [region, categories, ids, query].join("|");
  const count = counts[key] ?? CONTENT_PAGE_SIZE;
  const shown = places.slice(0, count);

  function revealTo(next: number) {
    if (next > count) setCounts(rememberCount(key, next));
  }

  function showMore() {
    // 받을 묶음까지 미리 펼쳐 두어, 도착하면 자리표시가 바로 카드로 바뀐다.
    revealTo(shown.length + CONTENT_PAGE_SIZE);
    if (shown.length === places.length) loadMore();
  }

  return {
    places,
    found,
    shown,
    isFiltered,
    isLoading,
    /** 더 받는 중이거나, 조건에 맞는 곳을 아직 다 찾아보지 못했다. */
    isLoadingMore:
      isLoadingMore || (isFiltered && hasMore && failedStep === null),
    /** 조건에 맞는 곳을 다 안다. */
    isComplete: !isLoading && !hasMore && failedStep === null,
    /** 지도를 맞출 곳이 정해졌다. */
    isFoundKnown: isSearching
      ? !isLoading && !hasMore && failedStep === null
      : !isLoading,
    canShowMore: shown.length < places.length || canLoadMore,
    failedStep,
    showMore,
    /** 지도에서 고른 곳이 목록에 나오게 한다. */
    reveal: (id: string) =>
      revealTo(places.findIndex((place) => place.id === id) + 1),
    retry,
  };
}
