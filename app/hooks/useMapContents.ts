import { useInfiniteQuery } from '@tanstack/react-query';
import { fetchContents } from '../services/contentService';

// 지도 홈 핀용 장소 목록. useContents와 같은 목록 API를 쓰지만 캐시 키를 따로 둔다 —
// 같은 키를 쓰면 지도에서 다음 페이지를 받을 때 홈 캐러셀 목록까지 늘어나 다시 섞인다.
export function useMapContents(regionId: string) {
  const query = useInfiniteQuery({
    queryKey: ['mapContents', regionId],
    queryFn: ({ pageParam }) => fetchContents([regionId], pageParam),
    initialPageParam: 0,
    getNextPageParam: (lastPage, allPages) => (lastPage.hasMore ? allPages.length : undefined),
  });

  const allItems = query.data?.pages.flatMap((page) => page.items) ?? [];
  const contents = Array.from(new Map(allItems.map((item) => [item.id, item])).values());

  return {
    contents,
    isLoading: query.isLoading,
    isError: query.isError,
    refetch: query.refetch,
    fetchNextPage: query.fetchNextPage,
    hasNextPage: query.hasNextPage,
    isFetchingNextPage: query.isFetchingNextPage,
  };
}
