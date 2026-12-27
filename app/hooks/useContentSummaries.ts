import { keepPreviousData, type QueryClient, useQuery } from '@tanstack/react-query';
import { fetchContentSummaries } from '../services/contentService';
import type { Content } from '../types/content';

// 예시 일정은 서버가 없어도 보여야 하므로 기본 머무는 시간을 이만큼만 기다린다.
const STAY_WAIT_MS = 3000;

const summariesQuery = (ids: string[]) => ({
  queryKey: ['content-summaries', [...ids].sort((a, b) => a.localeCompare(b)).join(',')],
  queryFn: () => fetchContentSummaries(ids),
});

// 장소별 기본 머무는 시간 문구. 바구니가 받아 둔 값이 있으면 다시 묻지 않고, 받지 못한 곳은 뺀다.
export async function loadStayDurations(
  queryClient: QueryClient,
  ids: string[],
): Promise<Record<string, string | null>> {
  const summaries = await Promise.race([
    queryClient.ensureQueryData(summariesQuery(ids)).catch((): Content[] => []),
    new Promise<Content[]>((resolve) => setTimeout(() => resolve([]), STAY_WAIT_MS)),
  ]);
  const byId = new Map(summaries.map((content) => [content.id, content]));
  return Object.fromEntries(
    ids.flatMap((id) => {
      // 바구니도 요약에 없는 곳은 상세로 채운다.
      const content = byId.get(id) ?? queryClient.getQueryData<Content>(['content-detail', id]);
      return content ? [[id, content.stayDuration]] : [];
    }),
  );
}

export function useContentSummaries(ids: string[]) {
  const query = useQuery({
    ...summariesQuery(ids),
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
