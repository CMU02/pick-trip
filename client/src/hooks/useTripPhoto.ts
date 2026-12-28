"use client";

import {
  type QueryClient,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

import { contentDetailQuery } from "@/hooks/contentDetailQuery";
import type { ItineraryResponse } from "@/types/itinerary";

// 사진을 찾아볼 앞쪽 장소의 수.
const MAX_PLACES = 3;

async function findPhoto(
  queryClient: QueryClient,
  ids: string[],
): Promise<string | null> {
  let failure: unknown = null;
  for (const id of ids) {
    try {
      const { imageUrl } = await queryClient.fetchQuery(contentDetailQuery(id));
      if (imageUrl) return imageUrl;
    } catch (err) {
      failure = err;
    }
  }
  // 받지 못한 것을 사진이 없는 것으로 남겨 두지 않는다. 다시 열면 다시 묻는다.
  if (failure) throw failure;
  return null;
}

/** 일정의 대표 사진. 먼저 들르는 곳부터 본다. 상세도 사진도 undefined는 받는 중, null은 없음. */
export function useTripPhoto(
  detail: ItineraryResponse | null | undefined,
): string | null | undefined {
  const queryClient = useQueryClient();
  const contentIds = detail?.days.flatMap((day) =>
    day.items.map((item) => item.contentId),
  );
  const ids = [...new Set(contentIds)].slice(0, MAX_PLACES);

  const { data, isError } = useQuery({
    queryKey: ["trip-photo", ids] as const,
    queryFn: () => findPhoto(queryClient, ids),
    enabled: Boolean(detail),
    staleTime: 1000 * 60 * 30,
    gcTime: 1000 * 60 * 60,
    // 장소마다 이미 한 번씩 다시 물었다.
    retry: false,
  });

  if (!detail) return detail;
  return isError ? null : data;
}
