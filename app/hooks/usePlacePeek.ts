import { useQuery } from '@tanstack/react-query';
import { fetchContentDetail } from '../services/contentService';
import type { Content } from '../types/content';
import { type PeekFact, peekFacts } from '../utils/placePeek';

export interface PlacePeekInfo {
  imageUrl: string | null;
  summary: string;
  facts: PeekFact[];
  // empty: 받았지만 적힌 것이 없음
  factsState: 'loading' | 'ready' | 'empty' | 'error';
  retry: () => void;
}

// 이미 가진 장소로 바로 그리고, 목록에 없는 운영 정보만 상세에서 채운다.
// 상세 화면과 같은 캐시를 써서 '자세히 보기'가 바로 그려지게 한다.
export function usePlacePeek(content: Content): PlacePeekInfo {
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ['content-detail', content.id],
    queryFn: () => fetchContentDetail(content.id),
  });
  const facts = peekFacts(data ?? content);
  return {
    imageUrl: content.imageUrl?.trim() || data?.imageUrl?.trim() || null,
    summary: (content.summary || data?.summary || '').trim(),
    facts,
    factsState: facts.length ? 'ready' : isPending ? 'loading' : isError ? 'error' : 'empty',
    retry: () => {
      refetch();
    },
  };
}
