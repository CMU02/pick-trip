import type { Content } from '../types/content';

export interface BasketCard {
  content: Content;
  // 요약·상세 조회 모두 실패해 이름과 빼기(✕)만 보여 주는 카드. content는 빼기용 자리표시자다.
  missing: boolean;
}

const FALLBACK_NAME = '불러오지 못한 장소';

// 바구니 순서대로 카드를 만든다. 일괄 요약(DB)에 없는 장소(TourAPI에서만 담긴 곳 등)는 상세 조회로
// 채우고, 그것도 없으면 바구니에 저장된 이름으로 빼기만 되는 카드를 만든다 — 카드가 없으면 뺄 방법이 없다.
export function mergeBasketCards(
  ids: string[],
  summaries: Content[],
  details: Content[],
  titles: Record<string, string | null | undefined>,
): BasketCard[] {
  const byId = new Map(details.map((content) => [content.id, content]));
  for (const content of summaries) byId.set(content.id, content);
  return ids.map((id) => {
    const found = byId.get(id);
    if (found) return { content: found, missing: false };
    return { content: placeholder(id, titles[id] || FALLBACK_NAME), missing: true };
  });
}

function placeholder(id: string, name: string): Content {
  return {
    id,
    regionId: '',
    name,
    category: 'attraction',
    summary: '',
    address: '',
    imageUrl: null,
    images: [],
    indoor: false,
    latitude: 0,
    longitude: 0,
    useTime: null,
    restDate: null,
    parking: null,
    stayDuration: null,
    reservationRequired: null,
    visitorStats: null,
    eventStartDate: null,
    eventEndDate: null,
  };
}
