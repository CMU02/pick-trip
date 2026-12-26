import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useMapStageStore } from "@/stores/mapStageStore";
import type { Content } from "@/types/content";
import { REGIONS } from "@/types/region";

import styles from "../chat.module.css";

// 서버가 지원 지역 밖의 장소를 줄 수도 있어, 그런 곳은 바구니에 담지 못하게 한다.
export function canAddToBasket(content: Content): boolean {
  return REGIONS.some((region) => region === content.region);
}

export function contentHref(id: string): string {
  return `/contents/${encodeURIComponent(id)}`;
}

export function NumberBadge({ value }: { value: number }) {
  return (
    <span
      data-slot="number"
      className="grid size-[22px] shrink-0 place-items-center rounded-full bg-primary font-semibold text-primary-foreground text-xs"
    >
      {value}
    </span>
  );
}

// 카드와 지도의 핀을 잇는다. 카드를 가리키면 그 핀이 강조되고, 번호가 있는 카드는
// 짝이 되는 핀을 가리키거나 골랐을 때 함께 강조된다.
export function usePinLink(numbers: Map<string, number>) {
  const hotId = useMapStageStore((s) => s.hotId);
  const selectedId = useMapStageStore((s) => s.selectedId);
  const hover = useMapStageStore((s) => s.hover);

  return (id: string) => {
    const isPaired = numbers.has(id);
    const isSelected = isPaired && id === selectedId;
    return {
      className: styles.card,
      "data-pin-card": isPaired ? id : undefined,
      "data-lit": isSelected || (isPaired && id === hotId) || undefined,
      "aria-current": isSelected || undefined,
      onPointerEnter: () => hover(id),
      onPointerLeave: () => hover(null),
      onFocus: () => hover(id),
      onBlur: () => hover(null),
    };
  };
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
