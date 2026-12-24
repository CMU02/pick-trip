import { RecommendedCard } from "@/components/RecommendedCard";
import type { Content } from "@/types/content";

interface ForYouCardProps {
  content: Content;
  hasRegion: boolean;
}

export function ForYouCard({ content, hasRegion }: ForYouCardProps) {
  return (
    <RecommendedCard
      content={content}
      detailHref={`/contents/${content.id}`}
      hasRegion={hasRegion}
    />
  );
}
