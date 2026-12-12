import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { fetchContentSummaries } from '../services/contentService';

export function useContentSummaries(ids: string[]) {
  const query = useQuery({
    queryKey: ['content-summaries', [...ids].sort((a, b) => a.localeCompare(b)).join(',')],
    queryFn: () => fetchContentSummaries(ids),
    enabled: ids.length > 0,
    // 항목을 빼면 키가 바뀌어 data가 비는데, 이전 데이터를 유지해 목록이 스켈레톤으로 깜빡이지 않게 한다.
    placeholderData: keepPreviousData,
  });

  // 같은 id 묶음은 쿼리 키가 같아 캐시를 공유하므로, 요청 순서가 아니라 호출한 ids 순서로 다시 맞춘다.
  const byId = new Map((query.data ?? []).map((content) => [content.id, content]));
  const contents = ids.flatMap((id) => byId.get(id) ?? []);

  return {
    contents,
    isLoading: query.isLoading,
    // 바뀐 ids로 새로 받는 동안 이전 결과를 보여 주는 중인지. 이때 빠진 id는 아직 "없는" 게 아니다.
    isPlaceholderData: query.isPlaceholderData,
    isError: query.isError,
    refetch: () => query.refetch(),
  };
}
