import { RecommendedCard } from "@/components/RecommendedCard";
import type { Content } from "@/types/content";

interface ForYouCardProps {
  content: Content;
  hasRegion: boolean;
}

// 상세에서 돌아올 곳을 알 수 있게 ?from=for-you를 붙이는 점만 다르다.
export function ForYouCard({ content, hasRegion }: ForYouCardProps) {
  return (
    <RecommendedCard
      content={content}
      detailHref={`/contents/${content.id}?from=for-you`}
      hasRegion={hasRegion}
    />
  );
}
