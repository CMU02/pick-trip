import { Icon } from "@/components/ui/icon";
import { CATEGORY_ICONS, type ContentCategory } from "@/types/content";

export type FallbackSize = "sm" | "md" | "lg" | "xl";

// 카테고리별 배경색은 두지 않는다 — 배경은 항상 같고 아이콘만 바뀐다.
const SIZE_MAP = {
  // ≤42px 썸네일: 원 없이 타일 배경 + 아이콘만
  sm: { circle: 0, icon: 19 },
  md: { circle: 48, icon: 21 },
  lg: { circle: 62, icon: 26 },
  xl: { circle: 84, icon: 36 },
} as const;

interface Props {
  category?: ContentCategory | null;
  size?: FallbackSize;
  className?: string;
}

// imageUrl이 없거나 이미지 로드에 실패했을 때 이미지 영역을 채우는 플레이스홀더.
// 텍스트 없이 카테고리 아이콘만 보여준다(회색 면 + 원형 타일). 카테고리
// 값이 없거나 매핑에 없으면 관광지(compass) 아이콘으로 폴백한다.
export function ContentImageFallback({
  category,
  size = "lg",
  className,
}: Props) {
  const iconName =
    (category && CATEGORY_ICONS[category]) ?? CATEGORY_ICONS.ATTRACTION;
  const { circle, icon } = SIZE_MAP[size];

  // 작은 썸네일: 원 없이 타일 배경 + 아이콘
  if (circle === 0) {
    return (
      <div
        aria-hidden
        className={`grid h-full w-full place-items-center bg-muted text-muted-foreground ${className ?? ""}`}
      >
        <Icon name={iconName} size={icon} />
      </div>
    );
  }

  return (
    <div
      aria-hidden
      className={`grid h-full w-full place-items-center bg-muted ${className ?? ""}`}
    >
      <div
        className="grid place-items-center rounded-full border border-border bg-background text-muted-foreground"
        style={{ width: circle, height: circle }}
      >
        <Icon name={iconName} size={icon} />
      </div>
    </div>
  );
}
