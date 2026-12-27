import type { Ref } from "react";

import { DamiFace, type DamiMood } from "@/components/DamiFace";
import { FOCUS_CLASS } from "@/components/surfaceStyles";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { cn } from "@/lib/utils";
import { useMapStageStore } from "@/stores/mapStageStore";

import { LOW_WIDE_SCREEN } from "../_lib/screens";
import styles from "./chat.module.css";

interface FoldedBarProps {
  ref?: Ref<HTMLButtonElement>;
  mood: DamiMood;
  // 지금 번호를 붙인 추천의 수와, 그 가운데 지도에 핀이 있는 수.
  placeCount: number;
  pinnedCount: number;
  isThinking: boolean;
  onOpen: () => void;
}

function textOf({
  placeCount,
  pinnedCount,
  isThinking,
}: Pick<FoldedBarProps, "placeCount" | "pinnedCount" | "isThinking">) {
  if (isThinking) return "갈 만한 곳을 살펴보고 있어요";
  if (placeCount === 0) return "담이와 나눈 대화가 있어요";
  return pinnedCount > 0
    ? `추천한 ${pinnedCount}곳을 지도에 표시했어요`
    : `담이가 ${placeCount}곳을 추천했어요`;
}

/** 접어 둔 대화. 누르면 다시 편다. */
export function FoldedBar({ ref, mood, onOpen, ...state }: FoldedBarProps) {
  const hasSelection = useMapStageStore((s) => s.selectedId !== null);
  const isLow = useMediaQuery(LOW_WIDE_SCREEN);

  return (
    <button
      ref={ref}
      type="button"
      aria-expanded={false}
      // 고른 핀의 간단 정보가 이 자리까지 온다. 가리면 담기를 누를 수 없다.
      hidden={hasSelection && isLow}
      onClick={onOpen}
      className={cn(
        styles.message,
        FOCUS_CLASS,
        "pointer-events-auto flex min-h-14 items-center gap-3 rounded-xl border border-border bg-background px-4 py-2 text-left shadow-md",
      )}
    >
      <DamiFace
        mood={state.isThinking ? "thinking" : mood}
        className="w-9 flex-none rounded-full"
      />
      <span
        aria-live="polite"
        className="min-w-0 flex-1 font-semibold text-[15px] leading-5"
      >
        {textOf(state)}
      </span>{" "}
      <span className="flex-none font-medium text-primary text-sm underline underline-offset-4">
        이어 보기
      </span>
    </button>
  );
}
