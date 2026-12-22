import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Content } from "@/types/content";
import { REGIONS } from "@/types/region";

// 서버가 지원 지역 밖의 장소를 줄 수도 있어, 그런 곳은 바구니에 담지 못하게 한다.
export function canAddToBasket(content: Content): boolean {
  return REGIONS.some((region) => region === content.region);
}

export function contentHref(id: string): string {
  return `/contents/${encodeURIComponent(id)}`;
}

export function NumberBadge({ value }: { value: number }) {
  return (
    <span className="grid size-[22px] shrink-0 place-items-center rounded-full bg-primary font-semibold text-primary-foreground text-xs">
      {value}
    </span>
  );
}

interface AddButtonProps {
  content: Content;
  added: boolean;
  disabled: boolean;
  className?: string;
  onToggle(content: Content): void;
}

export function AddButton({
  content,
  added,
  disabled,
  className,
  onToggle,
}: AddButtonProps) {
  const label = added ? "담았어요" : "담기";
  return (
    <Button
      type="button"
      variant={added ? "secondary" : "outline"}
      aria-pressed={added}
      aria-label={`${content.name} ${label}`}
      disabled={disabled}
      // 지난 답의 흐림은 부품 전체에 한 번만 준다.
      className={cn(
        "rounded-lg disabled:opacity-100 md:h-8 md:min-h-8",
        !added && "bg-background",
        className,
      )}
      onClick={() => onToggle(content)}
    >
      {label}
    </Button>
  );
}
