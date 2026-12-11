// biome-ignore-all lint/style/useNamingConvention: 매핑 테이블의 키가 서버 enum 이름(대문자)을 그대로 따른다
import type { CompanionType, StylePreference } from '../types/companion';
import type { Content, ContentCategory } from '../types/content';
import type { Priority } from '../types/priority';
import { nightsToApiDuration } from '../utils/tripDate';
import { apiClient } from './apiClient';
import { COMPANION_TO_API, STYLE_TO_API } from './basketService';
import { type ContentSummaryResponse, toContent } from './contentService';

export interface RecommendationInput {
  regionId: string;
  nights: number; // 0=당일
  travelDate: string | null; // 'YYYY-MM-DD'
  companion: CompanionType | null;
  stylePrefs: StylePreference[];
  excludeContentIds: string[];
  size?: number;
  category?: ContentCategory;
}

export interface RecommendedContent {
  content: Content;
  priority: Priority;
  reason: string;
}

interface RecommendationResponse {
  items: { content: ContentSummaryResponse; priority: string; reason: string }[];
}

const PRIORITY_FROM_API: Record<string, Priority> = {
  MUST_VISIT: 'must',
  PREFERRED: 'good',
  OPTIONAL: 'optional',
};

export async function fetchRecommendations(
  input: RecommendationInput,
): Promise<RecommendedContent[]> {
  const { data } = await apiClient.post<RecommendationResponse>('/recommendations', {
    region: input.regionId.toUpperCase(),
    duration: nightsToApiDuration(input.nights),
    // null이면 undefined로 바꿔 JSON에서 생략한다.
    travelDate: input.travelDate ?? undefined,
    conditions: [
      ...(input.companion ? [COMPANION_TO_API[input.companion]] : []),
      ...input.stylePrefs.map((style) => STYLE_TO_API[style]),
    ],
    excludeContentIds: input.excludeContentIds,
    size: input.size,
    category: input.category?.toUpperCase(),
  });
  return data.items.map((item) => ({
    content: toContent(item.content),
    priority: PRIORITY_FROM_API[item.priority] ?? 'optional',
    reason: item.reason,
  }));
}
