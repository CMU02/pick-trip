"use client";

import { useInfiniteQuery } from "@tanstack/react-query";

import { CONTENT_PAGE_SIZE, mergeUniqueContents } from "@/lib/content";
import { type GetContentsParams, getContents } from "@/services/contentService";
import type { Content, ContentsResponse } from "@/types/content";

// 지역 탭(시드 없는 조건)도 이 시간 동안은 신선한 것으로 간주해, 같은 조건으로
// 다시 마운트해도(탭 재선택) 즉시 백그라운드 refetch를 걸지 않는다. 콘텐츠
// 동기화 배치가 주 1회라(docs/plan/content-load-more.md) 넉넉히 잡아도 안전.
// (docs/plan/contents-list-tanstack-query-cache.md 참고)
export const CONTENT_LIST_STALE_TIME = 60 * 60 * 1000; // 1시간

export type ContentQueryParams = Omit<GetContentsParams, "page" | "size">;

interface UseLoadMoreContentsParams {
  // 검색 조건(지역/날짜/박수/동반자)이 바뀌면 새 쿼리로 취급되어 누적 상태가
  // 자동으로 초기화되도록, 조건을 그대로 쿼리 키에 포함한다.
  queryKey: readonly unknown[];
  queryParams: ContentQueryParams;
  // 서버 컴포넌트가 이미 이 조건으로 0페이지를 받아온 경우에만 넘긴다(예:
  // 지역 탭이 "전체"일 때). 조건이 바뀌어 SSR 데이터를 재사용할 수 없으면
  // 둘 다 생략한다 — 훅이 마운트 즉시 네트워크로 0페이지를 받아온다.
  initialContents?: Content[];
  initialTotal?: number;
}

interface UseLoadMoreContentsResult {
  contents: Content[];
  hasMore: boolean;
  // 시드도 없고 아직 아무 페이지도 못 받은 첫 로딩 상태(스켈레톤 표시용).
  isLoading: boolean;
  isLoadingMore: boolean;
  // 지금 loadMore를 부르면 다음 페이지를 받는지. 받는 중이거나 실패해 멈췄으면 아니다.
  canLoadMore: boolean;
  // 받지 못한 요청. 첫 요청이면 보여 줄 것이 없고, 더 받기면 앞서 받은 것이 남아 있다.
  failedStep: "first" | "more" | null;
  loadMore: () => void;
  // 받지 못한 요청만 다시 보낸다.
  retry: () => void;
}

export function useLoadMoreContents({
  queryKey,
  queryParams,
  initialContents,
  initialTotal,
}: UseLoadMoreContentsParams): UseLoadMoreContentsResult {
  const hasSeed = initialContents !== undefined && initialTotal !== undefined;

  const query = useInfiniteQuery<ContentsResponse>({
    queryKey,
    queryFn: ({ pageParam }) =>
      getContents({
        ...queryParams,
        page: pageParam as number,
        size: CONTENT_PAGE_SIZE,
      }),
    initialPageParam: 0,
    // 이번 페이지에서 아무 항목도 못 받았거나, 지금까지 받은 개수가 total에
    // 이미 도달했으면 더 요청하지 않는다. 지역별로 먼저 소진된 지역은 빈
    // items를 반환하므로(백엔드 확인 완료) 별도 에러 처리 없이 안전하다.
    getNextPageParam: (lastPage, allPages) => {
      if (lastPage.contents.length === 0) return undefined;
      const loadedCount = allPages.reduce(
        (sum, page) => sum + page.contents.length,
        0,
      );
      return loadedCount < lastPage.total ? allPages.length : undefined;
    },
    // 서버 컴포넌트가 이미 이 조건으로 받아온 0페이지가 있을 때만 시드한다.
    // 지역 탭 전환처럼 조건이 SSR 시점과 달라지면 시드를 생략해 마운트
    // 즉시 새 조건으로 네트워크 요청을 보내게 한다 — 그러지 않으면 다른
    // 조건(예: 전체 지역)의 데이터가 화면에 그대로 남는다.
    initialData: hasSeed
      ? {
          pages: [
            { contents: initialContents ?? [], total: initialTotal ?? 0 },
          ],
          pageParams: [0],
        }
      : undefined,
    // 시드가 있으면(SSR 0페이지) 무한대로 둬 재검증하지 않는다. 시드가 없는
    // 지역 탭도 최소 CONTENT_LIST_STALE_TIME 동안은 fresh로 간주해, 같은
    // 탭을 다시 선택할 때마다 매번 백그라운드 refetch가 나가지 않게 한다.
    staleTime: hasSeed ? Number.POSITIVE_INFINITY : CONTENT_LIST_STALE_TIME,
  });

  const hasData = query.data !== undefined;
  const contents = mergeUniqueContents(
    query.data?.pages.flatMap((page) => page.contents) ?? [],
  );

  let failedStep: UseLoadMoreContentsResult["failedStep"] = null;
  if (query.isError && !hasData) failedStep = "first";
  else if (query.isFetchNextPageError) failedStep = "more";

  // cancelRefetch의 기본값은 받던 요청을 버리고 다시 보내는 것이다.
  const loadMore = () => {
    void query.fetchNextPage({ cancelRefetch: false });
  };

  return {
    contents,
    hasMore: query.hasNextPage,
    // 인터넷이 끊기면 요청이 멈춘 채 기다리다 이어진다. 그동안도 받는 중으로 본다.
    isLoading: query.isPending,
    isLoadingMore: query.isFetchingNextPage || (hasData && query.isPaused),
    canLoadMore:
      query.hasNextPage && query.fetchStatus === "idle" && failedStep === null,
    failedStep,
    loadMore,
    retry: () => {
      if (failedStep === "first") void query.refetch();
      else loadMore();
    },
  };
}
