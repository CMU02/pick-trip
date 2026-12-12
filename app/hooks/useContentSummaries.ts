import { useQuery } from '@tanstack/react-query';
import { fetchContentSummaries } from '../services/contentService';

export function useContentSummaries(ids: string[]) {
  const query = useQuery({
    queryKey: ['content-summaries', [...ids].sort().join(',')],
    queryFn: () => fetchContentSummaries(ids),
    enabled: ids.length > 0,
  });

  // 같은 id 묶음은 쿼리 키가 같아 캐시를 공유하므로, 요청 순서가 아니라 호출한 ids 순서로 다시 맞춘다.
  const byId = new Map((query.data ?? []).map((content) => [content.id, content]));
  const contents = ids.flatMap((id) => byId.get(id) ?? []);

  return {
    contents,
    isLoading: query.isLoading,
    isError: query.isError,
    refetch: () => query.refetch(),
  };
}
