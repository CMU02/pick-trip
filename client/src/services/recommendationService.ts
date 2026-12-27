import {
  overrideContentImage,
  overrideContentName,
} from "@/lib/contentOverrides";
import type { Content, ContentCategory, VisitorStats } from "@/types/content";
import type { Region } from "@/types/region";
import {
  COMPANION_CONDITION_TO_SERVER,
  type CompanionCondition,
} from "@/types/travel-condition";

import { apiClient } from "./apiClient";

// 서버가 한 번에 받는 상한. 넘기면 요청 전체를 거절한다.
const EXCLUDE_LIMIT = 200;

export interface RecommendationQuery {
  region: Region;
  nights: number;
  travelDate: string | null;
  conditions: CompanionCondition[];
  category?: ContentCategory;
  size?: number;
  // 앞에 있는 것부터 보낸다.
  excludeContentIds: string[];
}

interface RecommendationResponse {
  items: {
    content: {
      contentId: string;
      title: string;
      address: string;
      firstImage: string | null;
      region: Region;
      category?: ContentCategory;
      summary?: string | null;
      indoor?: boolean;
      latitude?: number | null;
      longitude?: number | null;
      visitorStats?: VisitorStats | null;
      defaultStayMinutes?: number | null;
    };
  }[];
}

/** 정한 조건에 맞는 장소. 로그인하지 않아도 된다. */
export async function getRecommendations({
  region,
  nights,
  travelDate,
  conditions,
  category,
  size,
  excludeContentIds,
}: RecommendationQuery): Promise<Content[]> {
  const { data } = await apiClient.post<RecommendationResponse>(
    "/api/v1/recommendations",
    {
      region,
      // 서버는 박 수가 아니라 일수로 받는다.
      duration: nights + 1,
      travelDate: travelDate ?? undefined,
      conditions: conditions.map(
        (condition) => COMPANION_CONDITION_TO_SERVER[condition],
      ),
      category,
      size,
      excludeContentIds: excludeContentIds.slice(0, EXCLUDE_LIMIT),
    },
  );
  return data.items.map(({ content }) => ({
    id: content.contentId,
    name: overrideContentName(content.contentId, content.title),
    region: content.region,
    category: content.category,
    imageUrl: overrideContentImage(
      content.contentId,
      content.firstImage || null,
    ),
    address: content.address,
    summary: content.summary ?? undefined,
    indoor: content.indoor,
    latitude: content.latitude ?? undefined,
    longitude: content.longitude ?? undefined,
    visitorStats: content.visitorStats,
    defaultStayMinutes: content.defaultStayMinutes,
  }));
}
