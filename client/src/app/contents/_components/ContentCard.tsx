import { RecommendedCard } from "@/components/RecommendedCard";
import type { Content } from "@/types/content";

interface ContentCardProps {
  content: Content;
  hasRegion: boolean;
}

export function ContentCard({ content, hasRegion }: ContentCardProps) {
  return (
    <RecommendedCard
      content={content}
      detailHref={`/contents/${content.id}`}
      hasRegion={hasRegion}
    />
  );
}
