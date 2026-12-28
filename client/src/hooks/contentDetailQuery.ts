import { queryOptions } from "@tanstack/react-query";

import { getContentById } from "@/services/contentService";

/** 콘텐츠 상세. 좌표와 사진을 쓰는 곳이 모두 이것을 써서 한 번만 받는다. */
export const contentDetailQuery = (id: string) =>
  queryOptions({
    queryKey: ["content-detail", id] as const,
    queryFn: () => getContentById(id),
    staleTime: 1000 * 60 * 30,
    gcTime: 1000 * 60 * 60,
    retry: 1,
  });
