import { RecommendedCard } from "@/components/RecommendedCard";
import type { Content } from "@/types/content";

interface ExploreCardProps {
  content: Content;
  hasRegion: boolean;
}

// 둘러보다가 바로 담을 수 있게 담기 버튼을 둔다(#293). 찜은 상세에서 한다.
export function ExploreCard({ content, hasRegion }: ExploreCardProps) {
  return (
    <RecommendedCard
      content={content}
      detailHref={`/contents/${content.id}?from=explore`}
      hasRegion={hasRegion}
      hasFavorite={false}
    />
  );
}
