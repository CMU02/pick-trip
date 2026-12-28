import { skipToken, useQuery } from "@tanstack/react-query";

import { parseApiError } from "@/lib/errors";
import { getNearbyContents } from "@/services/contentService";
import type { ContentDetail, NearbyContent } from "@/types/content";

import { hasContentCoord } from "./contentCoord";

const NEARBY_SIZE = 3;
// 콘텐츠 동기화 배치가 주 1회라 넉넉히 잡아 같은 상세를 오가도 재요청하지 않는다.
const NEARBY_STALE_TIME = 60 * 60 * 1000;
// 서버가 기준 장소의 자리를 모른다. 다시 물어도 같은 답이다.
const NO_ORIGIN_CODES = ["CONTENT_LOCATION_UNKNOWN", "CONTENT_NOT_FOUND"];

const NONE: NearbyContent[] = [];

async function fetchNearby(id: string): Promise<NearbyContent[]> {
  try {
    const { contents } = await getNearbyContents(id, { size: NEARBY_SIZE });
    return contents.filter((content) => content.id !== id);
  } catch (err) {
    if (NO_ORIGIN_CODES.includes(parseApiError(err).code ?? "")) return NONE;
    throw err;
  }
}

/** 이 장소에서 가까운 곳. 목록과 지도 장면이 같은 것을 본다. */
export function useNearbyContents(
  content: Pick<ContentDetail, "id" | "latitude" | "longitude">,
): {
  contents: NearbyContent[];
  status: "loading" | "ready" | "error";
  retry(): void;
} {
  const { id } = content;
  const hasCoord = hasContentCoord(content);
  const { data, status, refetch } = useQuery({
    // "contents" 접두어를 피해 목록 캐시(로컬 스토리지 영속화)와 분리한다.
    queryKey: ["nearby-contents", id, NEARBY_SIZE],
    queryFn: hasCoord ? () => fetchNearby(id) : skipToken,
    staleTime: NEARBY_STALE_TIME,
  });

  let shown: "loading" | "ready" | "error" = "ready";
  if (hasCoord && status === "pending") shown = "loading";
  else if (hasCoord && status === "error") shown = "error";
  return {
    contents: data ?? NONE,
    status: shown,
    retry: () => void refetch(),
  };
}
