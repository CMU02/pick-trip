import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";

interface PhotoArrowsProps {
  onMove: (delta: 1 | -1) => void;
  className?: string;
}

// 손으로 누르는 화면에서는 넘기면 되므로 사진을 가리지 않는다.
const ARROW_CLASS =
  "absolute top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-background/95 text-foreground shadow-md outline-none transition-opacity focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-foreground pointer-coarse:hidden motion-reduce:transition-none";

/** 사진 양옆의 화살표. 끝에서 누르면 반대쪽 끝으로 간다. */
export function PhotoArrows({ onMove, className }: PhotoArrowsProps) {
  return (
    <>
      <button
        type="button"
        aria-label="이전 사진"
        onClick={() => onMove(-1)}
        className={cn(ARROW_CLASS, "left-3", className)}
      >
        <Icon name="chevron-left" size={20} />
      </button>
      <button
        type="button"
        aria-label="다음 사진"
        onClick={() => onMove(1)}
        className={cn(ARROW_CLASS, "right-3", className)}
      >
        <Icon name="chevron-right" size={20} />
      </button>
    </>
  );
}
