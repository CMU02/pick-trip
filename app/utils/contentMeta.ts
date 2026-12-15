import { CATEGORIES } from '../constants/categories';
import { REGIONS } from '../constants/regions';
import type { Content } from '../types/content';
import { getAddressArea } from './addressArea';

interface ContentMetaOptions {
  // 여러 지역을 섞어 보여 줄 때(검색 결과) 앞에 지역 이름을 붙인다.
  showRegion?: boolean;
  // 카테고리를 다른 곳(칩·섹션 제목)에서 이미 보여 주면 뺀다.
  showCategory?: boolean;
}

// 탐색 목록·축제 카드의 한 줄 메타("음식 · 화개면 · 실내").
// 목록 API에 있는 값만 쓴다 — 운영시간·주차 같은 상세 정보는 목록 응답에 없다.
// indoor가 false라고 야외라는 뜻은 아니라서 "실내"만 붙인다.
export function buildContentMeta(
  content: Pick<Content, 'regionId' | 'category' | 'address' | 'indoor'>,
  { showRegion = false, showCategory = true }: ContentMetaOptions = {},
): string {
  const parts = [
    showRegion ? REGIONS.find((r) => r.id === content.regionId)?.name : undefined,
    showCategory ? CATEGORIES.find((c) => c.id === content.category)?.label : undefined,
    getAddressArea(content.address) ?? undefined,
    content.indoor ? '실내' : undefined,
  ];
  return parts.filter((part): part is string => Boolean(part)).join(' · ');
}
