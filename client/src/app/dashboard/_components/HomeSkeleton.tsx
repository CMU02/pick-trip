import { CARD_CLASS, CARD_HEAD_CLASS } from "@/components/surfaceStyles";
import { cn } from "@/lib/utils";
import { HomeLayout } from "./HomeLayout";

const BLOCK_CLASS = "rounded bg-muted";

function CardPlaceholder({ headClassName }: { headClassName?: string }) {
  return (
    <div className={cn(CARD_CLASS, "@container flex h-full flex-col")}>
      <div className={cn(CARD_HEAD_CLASS, headClassName)}>
        <div className="flex h-11 flex-col justify-center gap-2">
          <div className={cn(BLOCK_CLASS, "h-4 w-32")} />
          <div className={cn(BLOCK_CLASS, "h-3.5 w-24")} />
        </div>
      </div>
      <div className="flex-1 bg-muted" />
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
      <CardPlaceholder headClassName="min-h-[124px] @sm:min-h-0" />
    ),
    region: <CardPlaceholder />,
    shortcuts: ["basket", "explore", "itineraries"].map((key) => (
      <ShortcutPlaceholder key={key} />
    )),
    dock: <div className={cn(CARD_CLASS, "h-[110px] max-md:h-[120px]")} />,
    isPlaceholder: true,
  };
}

export function HomeSkeleton() {
  return <HomeLayout {...skeletonSlots()} />;
}
