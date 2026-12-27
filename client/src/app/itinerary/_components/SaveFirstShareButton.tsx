import { Share01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";

import { SMALL_BUTTON_CLASS } from "@/components/surfaceStyles";
import { cn } from "@/lib/utils";

interface SaveFirstShareButtonProps {
  isDisabled: boolean;
  onClick: () => void;
}

/** 저장하지 않은 것이 있을 때의 공유 버튼. 링크는 서버에 저장된 일정만 보여 준다. */
export function SaveFirstShareButton({
  isDisabled,
  onClick,
}: SaveFirstShareButtonProps) {
  return (
    <button
      type="button"
      disabled={isDisabled}
      onClick={onClick}
      className={cn(SMALL_BUTTON_CLASS, "disabled:opacity-50")}
    >
      <HugeiconsIcon icon={Share01Icon} size={14} strokeWidth={2} />
      공유하기
    </button>
  );
}
