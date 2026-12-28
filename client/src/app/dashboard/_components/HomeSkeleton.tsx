import type { ReactNode } from "react";

import { CARD_CLASS, CARD_HEAD_CLASS } from "@/components/surfaceStyles";
import { cn } from "@/lib/utils";
import { HomeLayout, WEEK_HEAD_CLASS } from "./HomeLayout";

const BLOCK_CLASS = "rounded bg-muted";

interface CardPlaceholderProps {
  headClassName?: string;
  foot?: ReactNode;
}

function CardPlaceholder({
  headClassName = CARD_HEAD_CLASS,
  foot,
}: CardPlaceholderProps) {
  return (
    <div className={cn(CARD_CLASS, "@container flex h-full flex-col")}>
      <div className={headClassName}>
        <div className="flex h-11 flex-col justify-center gap-2">
          <div className={cn(BLOCK_CLASS, "h-4 w-32")} />
          <div className={cn(BLOCK_CLASS, "h-3.5 w-24")} />
        </div>
      </div>
      <div className="flex-1 bg-muted" />
      {foot}
    </div>
  );
}

function ShortcutPlaceholder() {
  return (
    <div
      className={cn(
        CARD_CLASS,
        "flex h-[74px] items-center gap-4 px-4 md:px-5",
      )}
    >
      <div className="size-10 flex-none rounded-lg bg-muted" />
      <div className="flex flex-col gap-2">
        <div className={cn(BLOCK_CLASS, "h-3.5 w-28")} />
        <div className={cn(BLOCK_CLASS, "h-3 w-36")} />
      </div>
    </div>
  );
}

// HomeClient가 실제 화면과 같은 자리에서 HomeLayout을 바꿔 끼우도록 칸의 내용만 만든다.
export function skeletonSlots(hasPicks = true) {
  return {
    week: hasPicks && (
      <CardPlaceholder
        headClassName={WEEK_HEAD_CLASS}
        foot={
          <div className="h-13 flex-none max-md:h-15 max-[479px]:h-26 pointer-coarse:h-15 pointer-coarse:max-[479px]:h-26" />
        }
      />
    ),
    region: <CardPlaceholder />,
    shortcuts: ["basket", "explore", "itineraries"].map((key) => (
      <ShortcutPlaceholder key={key} />
    )),
    // 위에는 예시 칩이 한 줄 놓인다.
    dock: (
      <div className="pt-[42px] max-md:pt-[54px] pointer-coarse:pt-[54px]">
        <div
          className={cn(
            CARD_CLASS,
            "h-[50px] rounded-lg max-md:h-[58px] pointer-coarse:h-[58px]",
          )}
        />
      </div>
    ),
    isPlaceholder: true,
  };
}

export function HomeSkeleton() {
  return <HomeLayout {...skeletonSlots()} />;
}
