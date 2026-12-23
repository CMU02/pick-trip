import { FavouriteIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";

import { cn } from "@/lib/utils";

/** 찜 하트. 찜하면 채운 빨간 하트, 아니면 테두리만 있는 하트다. */
export function FavoriteIcon({ active }: { active: boolean }) {
  return (
    <HugeiconsIcon
      icon={FavouriteIcon}
      size={18}
      strokeWidth={2}
      className={cn(active && "text-primary [&_path]:fill-current")}
    />
  );
}
