import { type ReactNode, type Ref, useRef } from "react";

import { FOCUS_CLASS, SMALL_BUTTON_CLASS } from "@/components/surfaceStyles";
import { STAY_MAX, STAY_MIN, STAY_STEP } from "@/lib/basketEdit";
import { formatMinutes } from "@/lib/dami/surfaceRules";
import { cn } from "@/lib/utils";

interface StepButtonProps {
  label: string;
  isFaded: boolean;
  onPress: () => void;
  ref?: Ref<HTMLButtonElement>;
  children: ReactNode;
}

/** 값을 한 칸 옮기는 버튼. 끝에 닿아도 누르던 포커스를 잃지 않게 흐리게만 한다. */
export function StepButton({
  label,
  isFaded,
  onPress,
  ref,
  children,
}: StepButtonProps) {
  return (
    <button
      ref={ref}
      type="button"
      aria-label={label}
      aria-disabled={isFaded || undefined}
      className={cn(
        FOCUS_CLASS,
        "grid size-8 flex-none place-items-center rounded-md border border-input bg-background text-base leading-none transition-colors hover:bg-accent aria-disabled:opacity-50 aria-disabled:hover:bg-background max-md:size-11 pointer-coarse:size-11",
      )}
      onClick={onPress}
    >
      <span aria-hidden="true">{children}</span>
    </button>
  );
}

// 보이는 시간이 어디서 왔는지. 직접 정한 값, 장소의 기본값, 아직 받는 중, 받지 못함.
export type StaySource = "picked" | "default" | "loading" | "failed";

const SOURCE_NOTES: Record<StaySource, string | null> = {
  picked: null,
  default: "장소 기본값이에요",
  loading: "장소 기본값을 불러오는 중이에요",
  failed: "장소 기본값을 불러오지 못했어요",
};

interface StayStepperProps {
  name: string;
  minutes: number;
  source: StaySource;
  onStep: (dir: 1 | -1) => void;
  onRetry: () => void;
}

export function StayStepper({
  name,
  minutes,
  source,
  onStep,
  onRetry,
}: StayStepperProps) {
  const longerRef = useRef<HTMLButtonElement>(null);
  // 기본값을 모를 때의 시간은 임시라, 거기서 더하고 빼면 엉뚱한 값이 저장된다.
  const isUnknown = source === "loading" || source === "failed";
  const isShortest = isUnknown || minutes <= STAY_MIN;
  const isLongest = isUnknown || minutes >= STAY_MAX;
  const label = `${name} 머무는 시간 ${STAY_STEP}분`;
  const note = SOURCE_NOTES[source];

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <div className="flex items-center gap-1">
        <StepButton
          label={`${label} 줄이기`}
          isFaded={isShortest}
          onPress={() => !isShortest && onStep(-1)}
        >
          −
        </StepButton>
        <span
          aria-live="polite"
          className="min-w-[92px] text-center text-sm font-medium tabular-nums"
        >
          {formatMinutes(minutes)}
        </span>
        <StepButton
          ref={longerRef}
          label={`${label} 늘리기`}
          isFaded={isLongest}
          onPress={() => !isLongest && onStep(1)}
        >
          +
        </StepButton>
      </div>
      {note && <p className="text-[13px] text-muted-foreground">{note}</p>}
      {source === "failed" && (
        <button
          type="button"
          aria-label={`${name} 장소 기본값 다시 시도`}
          className={cn(SMALL_BUTTON_CLASS, "shadow-none")}
          onClick={() => {
            // 다시 묻는 동안 이 버튼이 사라진다.
            longerRef.current?.focus();
            onRetry();
          }}
        >
          다시 시도
        </button>
      )}
    </div>
  );
}
