import { applyContentImageOverride } from '../constants/contentImageOverrides';
import type { Content, ContentCategory, VisitorStats } from '../types/content';
import type { NearbyContentItem, NearbyDistanceBasis } from '../types/nearbyContent';
import { toPhotoUrl } from '../utils/placePhoto';
import { apiClient } from './apiClient';

// 지역(시군구) 단위 근사치라 approximate는 항상 true로 내려온다. totalVisitors만 있고
// dailyAverageVisitors/period가 없는 경우(집계 방식이 더 거친 지역)도 있어 전부 nullable.
interface VisitorStatsResponse {
  totalVisitors: number | null;
  dailyAverageVisitors: number | null;
  period: string | null;
  source: string;
  baseDate: string;
  approximate: boolean;
}

function toVisitorStats(item: VisitorStatsResponse | null): VisitorStats | null {
  if (!item) return null;
  return {
    totalVisitors: item.totalVisitors,
    dailyAverageVisitors: item.dailyAverageVisitors,
    period: item.period,
    source: item.source,
    baseDate: item.baseDate,
    approximate: true,
  };
}

export interface ContentSummaryResponse {
  contentId: string;
  title: string;
  contentTypeId: number;
  address: string;
  firstImage: string;
  latitude: number;
  longitude: number;
  category: string;
  summary: string | null;
  indoor: boolean;
  region: string;
  visitorStats: VisitorStatsResponse | null;
  // 일정 생성이 이 장소에 쓰는 기본 체류 시간(분). 예전 서버 응답에는 없다.
  defaultStayMinutes?: number | null;
  // 대형마트처럼 여행지로 보기 어려운 매장. 예전 서버 응답에는 없다.
  everydayStore?: boolean;
}

interface ContentListResponse {
  totalCount: number;
  page: number;
  size: number;
  items: ContentSummaryResponse[];
}

// 지역당 한 페이지 크기. 탐색 화면(splitAcrossRegions)은 이 개수를 지역 수로 나눠 받아 합계를 맞춘다 —
// 지역당 20개면 3개 지역에서 60개를 한꺼번에 그려 첫 화면과 이미지 로딩이 느려졌다. 첫 페이지만
// 쓰는 화면(일정 결과의 장소 추가 후보, 홈 FOR YOU)은 다음 페이지를 못 불러오니 지역당 20개를 유지한다.
const PAGE_SIZE = 20;

export function toContent(item: ContentSummaryResponse): Content {
  const imageUrl = toPhotoUrl(item.firstImage);
  return applyContentImageOverride({
    id: item.contentId,
    regionId: item.region.toLowerCase(),
    name: item.title,
    category: item.category.toLowerCase() as ContentCategory,
    summary: item.summary ?? '',
    address: item.address,
    imageUrl,
    images: imageUrl ? [imageUrl] : [],
    contentTypeId: item.contentTypeId,
    indoor: item.indoor,
    latitude: item.latitude,
    longitude: item.longitude,
    // 목록 응답엔 운영시간 등 상세 정보가 없다 — 상세 조회에서만 채워진다.
    useTime: null,
    restDate: null,
    parking: null,
    // 바구니 체류 스테퍼가 서버 일정 생성과 같은 기본값에서 시작하게 한다(parseStayDurationMinutes가 "N분"을 읽는다).
    stayDuration: item.defaultStayMinutes == null ? null : `${item.defaultStayMinutes}분`,
    reservationRequired: null,
    visitorStats: toVisitorStats(item.visitorStats),
    eventStartDate: null,
    eventEndDate: null,
    everydayStore: item.everydayStore ?? false,
  });
}

export interface ContentPage {
  items: Content[];
  hasMore: boolean;
}

async function fetchContentsPage(
  regionId: string,
  page: number,
  size: number,
): Promise<{ items: Content[]; totalCount: number }> {
  const { data } = await apiClient.get<ContentListResponse>('/contents', {
    params: { region: regionId.toUpperCase(), page, size },
  });
  return { items: data.items.map(toContent), totalCount: data.totalCount };
}

export async function fetchContents(
  regionIds: string[],
  page: number,
  splitAcrossRegions = false,
): Promise<ContentPage> {
  const size = splitAcrossRegions
    ? Math.ceil(PAGE_SIZE / Math.max(1, regionIds.length))
    : PAGE_SIZE;
  const results = await Promise.all(
    regionIds.map((regionId) => fetchContentsPage(regionId, page, size)),
  );
  return {
    items: results.flatMap((r) => r.items),
    hasMore: results.some((r) => (page + 1) * size < r.totalCount),
  };
}

interface ContentDetailResponse {
  contentId: string;
  title: string;
  contentTypeId: number;
  address: string;
  latitude: number;
  longitude: number;
  summary: string | null;
  category: string;
  indoor: boolean;
  region: string;
  images: { imageUrl: string; title: string }[];
  useTime: string | null;
  restDate: string | null;
  parking: string | null;
  stayDuration: string | null;
  reservationRequired: string | null;
  visitorStats: VisitorStatsResponse | null;
  // 예전 서버 응답에는 없다.
  eventStartDate?: string | null;
  eventEndDate?: string | null;
}

function toContentFromDetail(item: ContentDetailResponse): Content {
  const images = item.images.flatMap((image) => toPhotoUrl(image.imageUrl) ?? []);
  return applyContentImageOverride({
    id: item.contentId,
    regionId: item.region.toLowerCase(),
    name: item.title,
    category: item.category.toLowerCase() as ContentCategory,
    summary: item.summary ?? '',
    address: item.address,
    imageUrl: images[0] ?? null,
    images,
    contentTypeId: item.contentTypeId,
    indoor: item.indoor,
    latitude: item.latitude,
    longitude: item.longitude,
    useTime: item.useTime,
    restDate: item.restDate,
    parking: item.parking,
    stayDuration: item.stayDuration,
    reservationRequired: item.reservationRequired,
    visitorStats: toVisitorStats(item.visitorStats),
    eventStartDate: item.eventStartDate ?? null,
    eventEndDate: item.eventEndDate ?? null,
  });
}

export async function fetchContentDetail(contentId: string): Promise<Content> {
  const { data } = await apiClient.get<ContentDetailResponse>(`/contents/${contentId}`);
  return toContentFromDetail(data);
}

interface NearbyContentItemResponse {
  contentId: string;
  title: string;
  contentTypeId: string;
  address: string;
  firstImage: string;
  latitude: number;
  longitude: number;
  category: string;
  summary: string | null;
  region: string | null;
  distanceKm: number;
  durationMinutes: number | null;
  distanceBasis: NearbyDistanceBasis;
}

interface NearbyContentResponse {
  originContentId: string;
  radiusKm: number;
  source: 'LOCAL' | 'TOURAPI';
  items: NearbyContentItemResponse[];
}

function toNearbyContentItem(item: NearbyContentItemResponse): NearbyContentItem {
  // applyContentImageOverride는 Content 쪽 필드명(id/name)을 기준으로 동작해서,
  // NearbyContentItem의 contentId/title은 잠깐 그 모양으로 바꿔 넣었다 뺀다.
  const overridden = applyContentImageOverride({
    id: item.contentId,
    name: item.title,
    imageUrl: toPhotoUrl(item.firstImage),
  });
  return {
    contentId: item.contentId,
    title: overridden.name,
    address: item.address,
    imageUrl: overridden.imageUrl,
    category: item.category.toLowerCase() as ContentCategory,
    summary: item.summary,
    region: item.region ? item.region.toLowerCase() : null,
    distanceKm: item.distanceKm,
    durationMinutes: item.durationMinutes,
    distanceBasis: item.distanceBasis,
  };
}

// 콘텐츠 상세의 "주변 콘텐츠" 추천용. 비로그인도 허용되는 API라 게스트 화면에서도 그대로 쓴다.
export async function fetchNearbyContents(
  contentId: string,
  options?: { radiusKm?: number; size?: number },
): Promise<NearbyContentItem[]> {
  const { data } = await apiClient.get<NearbyContentResponse>(`/contents/${contentId}/nearby`, {
    params: { radiusKm: options?.radiusKm, size: options?.size },
  });
  return data.items.map(toNearbyContentItem);
}

// 바구니·담이 카드용 — 상세 조회(건당 TourAPI 최대 3콜) 대신 DB에서 한 번에 받는다. 서버가 요청 순서를 지킨다.
// 서버가 한 번에 30개까지만 받는다 — 바구니는 상한이 없어 나눠서 병렬로 부른다.
const SUMMARY_CHUNK = 30;

export async function fetchContentSummaries(ids: string[]): Promise<Content[]> {
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += SUMMARY_CHUNK) chunks.push(ids.slice(i, i + SUMMARY_CHUNK));
  const pages = await Promise.all(
    chunks.map((contentIds) =>
      apiClient.post<{ items: ContentSummaryResponse[] }>('/contents/summaries', { contentIds }),
    ),
  );
  return pages.flatMap(({ data }) => data.items.map(toContent));
}
