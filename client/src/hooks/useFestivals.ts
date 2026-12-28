import { skipToken, useQuery } from "@tanstack/react-query";

import { CONTENT_LIST_STALE_TIME } from "@/hooks/useLoadMoreContents";
import { getFestivals } from "@/services/contentService";
import type { Content } from "@/types/content";
import type { Region } from "@/types/region";

const NONE: Content[] = [];

/** 한 지역의 축제. 덧붙여 보여 주는 줄이라 받지 못하면 없는 것으로 본다. */
export function useFestivals(region: Region | null): {
  festivals: Content[];
  isLoading: boolean;
} {
  const { data, isLoading } = useQuery({
    queryKey: ["festivals", region],
    queryFn: region ? ({ signal }) => getFestivals(region, signal) : skipToken,
    staleTime: CONTENT_LIST_STALE_TIME,
  });
  return { festivals: data ?? NONE, isLoading };
}
