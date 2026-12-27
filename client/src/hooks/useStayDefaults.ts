"use client";

import {
  type UseQueryResult,
  useQueries,
  useQueryClient,
} from "@tanstack/react-query";
import { useState } from "react";

import { contentCoord } from "@/lib/geo";
import { getContentSummaries } from "@/services/contentService";
import type { BasketItem } from "@/types/basket";
import type { Content, ContentCategory } from "@/types/content";
import type { LatLng } from "@/types/map";

const QUERY_KEY = "stay-defaults";

interface StayDefaults {
  // 서버가 정한 기본 머무는 시간. 아직 모르면 없고, 서버에도 없으면 null이다.
  defaults: Map<string, number | null>;
  coords: Map<string, LatLng>;
  // 찜에서 담은 장소에는 분류가 없을 수 있다.
  categories: Map<string, ContentCategory>;
  // 묻지 못한 곳.
  failedIds: Set<string>;
  isLoading: boolean;
  // 묻지 못한 곳만 다시 묻는다.
  retry: () => void;
}

// 밖에 두어야 받은 것이 그대로일 때 같은 값을 돌려받는다.
const combineAnswers = (results: UseQueryResult<Content[]>[]) =>
  results.map(({ status, data }) => ({ status, contents: data ?? [] }));

/** 기본 머무는 시간을 물어야 하는 곳. */
export const unknownStayIds = (items: BasketItem[]) =>
  items
    .filter((item) => item.content.defaultStayMinutes === undefined)
    .map((item) => item.content.id);

export const stayDefaultsQuery = (ids: string[]) => ({
  queryKey: [QUERY_KEY, ids],
  queryFn: () => getContentSummaries(ids),
  staleTime: 1000 * 60 * 30,
});

/**
 * 담은 장소의 기본 머무는 시간. 상세와 주변에서 담은 장소에는 없어 그런 곳만 한 번에
 * 묻고, 함께 오는 좌표와 분류도 채운다.
 */
export function useStayDefaults(items: BasketItem[]): StayDefaults {
  const queryClient = useQueryClient();
  const unknownIds = unknownStayIds(items);

  // 한 번 물은 곳은 다시 묻지 않는다. 뒤에 담은 곳을 묻지 못해도 앞서 받은 값은 남는다.
  const [batches, setBatches] = useState<string[][]>([]);
  const asked = new Set(batches.flat());
  const newIds = unknownIds.filter((id) => !asked.has(id));
  if (newIds.length > 0) setBatches([...batches, newIds]);

  const answers = useQueries({
    queries: batches.map(stayDefaultsQuery),
    combine: combineAnswers,
  });

  const defaults = new Map<string, number | null>();
  const coords = new Map<string, LatLng>();
  const categories = new Map<string, ContentCategory>();
  const failedIds = new Set<string>();
  batches.forEach((ids, index) => {
    const status = answers[index]?.status;
    for (const id of ids) {
      if (status === "success") defaults.set(id, null);
      if (status === "error") failedIds.add(id);
    }
  });
  for (const content of [
    ...answers.flatMap((answer) => answer.contents),
    ...items.map((item) => item.content),
  ]) {
    if (content.defaultStayMinutes !== undefined) {
      defaults.set(content.id, content.defaultStayMinutes);
    }
    const coord = contentCoord(content);
    if (coord) coords.set(content.id, coord);
    if (content.category) categories.set(content.id, content.category);
  }

  // 물은 뒤에 바구니에서 뺀 곳은 기다리거나 다시 묻지 않는다.
  const isNeeded = (ids: readonly string[]) =>
    ids.some((id) => unknownIds.includes(id));

  return {
    defaults,
    coords,
    categories,
    failedIds,
    isLoading: batches.some(
      (ids, index) => answers[index]?.status === "pending" && isNeeded(ids),
    ),
    retry: () =>
      void queryClient.refetchQueries({
        queryKey: [QUERY_KEY],
        type: "active",
        predicate: ({ state, queryKey: [, ids] }) =>
          state.status === "error" && isNeeded(ids as string[]),
      }),
  };
}
