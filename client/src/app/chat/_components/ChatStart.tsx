import Link from "next/link";

import { SMALL_BUTTON_CLASS } from "@/components/surfaceStyles";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { useIsMobile, useMediaQuery } from "@/hooks/useMediaQuery";
import { cn } from "@/lib/utils";
import { useMapStageStore } from "@/stores/mapStageStore";
import { REGION_LABELS, REGIONS, type Region } from "@/types/region";

import { LOW_WIDE_SCREEN } from "../_lib/screens";
import styles from "./chat.module.css";

const EXAMPLE_TAILS = [
  " 당일치기, 아이와 함께",
  " 1박 2일, 부모님과",
  "에서 비 와도 갈 만한 곳",
];

// 지역이 셋보다 적거나 많아도 맞도록 지역을 돌려 쓴다.
const EXAMPLES = EXAMPLE_TAILS.map(
  (tail, i) => `${REGION_LABELS[REGIONS[i % REGIONS.length]]}${tail}`,
);

interface ChatStartProps {
  // 아직 정하지 않았으면 null이다. 지도는 그때도 첫 지역을 비춘다.
  tripRegion: Region | null;
  // 지금 지도에 보이는 곳의 수. 다 받지 못했거나 지도가 없으면 null이다.
  visibleCount: number | null;
  isPlacesError: boolean;
  isBusy: boolean;
  hasPastTalks: boolean;
  onRetryPlaces: () => void;
  onRegionChange: (region: Region) => void;
  onExample: (text: string) => void;
}

function summaryOf(visibleCount: number | null) {
  if (visibleCount === null) {
    return {
      title: "어디로, 며칠, 누구와 가세요?",
      detail: "담이가 고른 곳을 지도에 바로 표시할게요.",
    };
  }
  if (visibleCount === 0) {
    return {
      title: "지금 지도에는 보이는 곳이 없어요",
      detail: "지도를 옮기거나 담이에게 물어보세요.",
    };
  }
  return {
    title: `지금 지도에 보이는 곳은 ${visibleCount}곳이에요`,
    detail: "핀을 누르거나 담이에게 물어보세요.",
  };
}

/** 아직 묻지 않았을 때 지도 위에 뜨는 요약과 예시. */
export function ChatStart({
  tripRegion,
  visibleCount,
  isPlacesError,
  isBusy,
  hasPastTalks,
  onRetryPlaces,
  onRegionChange,
  onExample,
}: ChatStartProps) {
  const hasSelection = useMapStageStore((s) => s.selectedId !== null);
  const isMobile = useIsMobile();
  const isLow = useMediaQuery(LOW_WIDE_SCREEN);
  const { title, detail } = summaryOf(visibleCount);

  function handleRegionChange(value: string) {
    const picked = REGIONS.find((option) => option === value);
    if (picked && picked !== tripRegion) onRegionChange(picked);
  }

  return (
    <div className={cn(styles.start, "flex flex-col gap-2.5")}>
      {hasPastTalks && (
        <Button
          variant="outline"
          hidden={hasSelection && isLow}
          className="pointer-events-auto absolute top-3 left-3 rounded-lg shadow-md md:top-5 md:left-5"
          asChild
        >
          <Link href="/chat/history">지난 대화</Link>
        </Button>
      )}
      <div
        // 고른 핀의 간단 정보가 이 자리까지 온다. 가리면 담기를 누를 수 없다.
        hidden={hasSelection && (isMobile || isLow)}
        className="pointer-events-auto flex items-center gap-3 rounded-xl border border-border bg-background py-3 pr-3 pl-4 shadow-md"
      >
        <div className="min-w-0 flex-1">
          {isPlacesError ? (
            <p role="status" className="font-semibold text-[15px] leading-5">
              장소를 불러오지 못했어요
            </p>
          ) : (
            <>
              <p className="font-semibold text-[15px] leading-5">{title}</p>
              <p className="mt-0.5 text-[13px] text-muted-foreground leading-[18px]">
                {detail}
              </p>
            </>
          )}
        </div>
        {isPlacesError && (
          <Button
            variant="outline"
            className="rounded-lg"
            onClick={onRetryPlaces}
          >
            다시 시도
          </Button>
        )}
        <div className="relative flex-none">
          <select
            aria-label="여행 지역"
            value={tripRegion ?? ""}
            disabled={isBusy}
            onChange={(event) => handleRegionChange(event.target.value)}
            // iOS는 16px보다 작은 선택 칸을 누르면 화면을 확대한다.
            className="h-11 cursor-pointer appearance-none rounded-lg border border-input bg-background pr-8 pl-3 font-medium text-base shadow-xs outline-none hover:bg-accent focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-default disabled:opacity-50 md:h-9 md:text-sm pointer-coarse:h-11 pointer-coarse:text-base"
          >
            {!tripRegion && (
              <option value="" disabled>
                지역 고르기
              </option>
            )}
            {REGIONS.map((option) => (
              <option key={option} value={option}>
                {REGION_LABELS[option]}
              </option>
            ))}
          </select>
          <Icon
            name="chevron-down"
            size={16}
            className="-translate-y-1/2 pointer-events-none absolute top-1/2 right-2.5 text-muted-foreground"
          />
        </div>
      </div>
      {/* 옆으로 넘기는 칸이 잘라 내는 focus 테두리만큼 안쪽에 여백을 둔다. */}
      <ul
        aria-label="이렇게 물어보세요"
        hidden={hasSelection && isLow}
        className="-m-1 pointer-events-auto flex gap-1.5 overflow-x-auto p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {EXAMPLES.map((example) => (
          <li key={example} className="flex-none">
            <button
              type="button"
              className={SMALL_BUTTON_CLASS}
              onClick={() => onExample(example)}
            >
              {example}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
