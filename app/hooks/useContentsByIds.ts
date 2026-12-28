import { type QueryClient, useQueries } from '@tanstack/react-query';
import { fetchContentDetail } from '../services/contentService';
import type { Content } from '../types/content';

// 장소 이름 때문에 일정 만들기가 오래 멈추지 않게, 상세 조회를 이만큼만 기다린다.
export const NAME_WAIT_MS = 3000;

const detailQuery = (id: string) => ({
  queryKey: ['content-detail', id],
  queryFn: () => fetchContentDetail(id),
});

// 장소 이름을 모은다. 아는 이름(바구니에 저장된 것)이 있으면 그대로 쓰고, 없는 곳만 상세로
// 채운다. 끝내 모르는 곳은 null이고 에러를 던지지 않는다.
export async function loadPlaceNames(
  client: QueryClient,
  ids: string[],
  known: Record<string, string | null | undefined>,
): Promise<Record<string, string | null>> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), NAME_WAIT_MS);
  });
  const names = await Promise.all(
    ids.map(async (id) => {
      const name = known[id]?.trim();
      if (name) return name;
      const detail = client.ensureQueryData(detailQuery(id)).catch(() => null);
      return (await Promise.race([detail, timeout]))?.name || null;
    }),
  );
  clearTimeout(timer);
  return Object.fromEntries(ids.map((id, index) => [id, names[index]]));
}

export function useContentsByIds(contentIds: string[]) {
  const results = useQueries({ queries: contentIds.map(detailQuery) });

  const contents = results
    .map((result) => result.data)
    .filter((content): content is Content => content !== undefined);

  return {
    contents,
    isLoading: results.some((result) => result.isLoading),
    isError: results.some((result) => result.isError),
    refetch: () => Promise.all(results.map((result) => result.refetch())),
  };
}
