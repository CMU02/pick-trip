import Link from "next/link";

import { Button } from "@/components/ui/button";
import type { DamiChange } from "@/types/dami";

interface ChangeCardProps {
  change: DamiChange;
  // 가장 최근 변경이고 그 뒤로 사용자가 말하지 않았을 때만 되돌릴 수 있다.
  isLatest: boolean;
  isDisabled: boolean;
  onUndo: () => void;
}

export function ChangeCard({
  change,
  isLatest,
  isDisabled,
  onUndo,
}: ChangeCardProps) {
  return (
    <section
      aria-label="바뀐 여행 조건"
      className="rounded-[10px] bg-muted px-3.5 py-3 text-sm leading-5"
    >
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5">
        {change.rows.map((row, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: 이름이 같은 장소가 있으면 label이 겹치고, 줄은 바뀌지 않는다
          <div key={`${i}-${row.label}`} className="contents">
            <dt className="text-muted-foreground">{row.label}</dt>
            <dd>
              <del className="text-muted-foreground">
                <span className="sr-only">이전 </span>
                {row.before}
              </del>
              <span aria-hidden="true"> → </span>
              <ins className="font-medium no-underline">
                <span className="sr-only">지금 </span>
                {row.after}
              </ins>
              {row.reason && (
                <span className="mt-0.5 block text-[13px] text-muted-foreground leading-[18px]">
                  {row.reason}
                </span>
              )}
            </dd>
          </div>
        ))}
      </dl>
      <div className="mt-1 -mb-1.5 flex items-center gap-4">
        {isLatest && change.undo === "available" && (
          <Button
            variant="link"
            className="px-0 text-foreground underline"
            disabled={isDisabled}
            onClick={onUndo}
          >
            되돌리기
          </Button>
        )}
        {change.undo === "undone" && (
          <p className="py-3 text-muted-foreground">되돌렸어요</p>
        )}
        {isLatest && change.undo === "changed" && (
          <p className="py-3 text-muted-foreground">
            그 뒤로 바뀐 것이 있어 되돌리지 않았어요
          </p>
        )}
        <Button variant="link" className="px-0 text-muted-foreground" asChild>
          <Link href="/basket">바구니에서 보기</Link>
        </Button>
      </div>
    </section>
  );
}
