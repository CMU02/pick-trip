"use client";

import { SMALL_BUTTON_CLASS } from "@/components/surfaceStyles";
import { cn } from "@/lib/utils";
import {
  DURATION_PRESETS,
  type TravelDuration,
} from "@/types/travel-condition";

interface DurationSelectorProps {
  value: TravelDuration | null;
  customNights: number;
  onSelect: (duration: TravelDuration) => void;
  onCustomNightsChange: (nights: number) => void;
}

const STEP_BUTTON = cn(
  SMALL_BUTTON_CLASS,
  "size-10 px-0 text-base max-md:size-11 pointer-coarse:size-11",
);

export function DurationSelector({
  value,
  customNights,
  onSelect,
  onCustomNightsChange,
}: DurationSelectorProps) {
  return (
    <div>
      <h2 className="text-base leading-6 font-semibold">기간</h2>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {DURATION_PRESETS.map((preset) => {
          const selected = value === preset.value;
          return (
            <button
              key={preset.value}
              type="button"
              onClick={() => onSelect(preset.value)}
              aria-pressed={selected}
              className={cn(
                SMALL_BUTTON_CLASS,
                "h-10 text-sm",
                selected && "border-foreground bg-accent font-semibold",
              )}
            >
              {preset.label}
            </button>
          );
        })}
      </div>

      {value === "CUSTOM" && (
        <div className="mt-3 flex items-center gap-3">
          <span className="text-sm text-muted-foreground">숙박</span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label="숙박 일수 줄이기"
              onClick={() =>
                onCustomNightsChange(Math.max(1, customNights - 1))
              }
              className={STEP_BUTTON}
            >
              −
            </button>
            <span className="min-w-14 text-center text-sm font-semibold tabular-nums">
              {customNights}박
            </span>
            <button
              type="button"
              aria-label="숙박 일수 늘리기"
              onClick={() =>
                onCustomNightsChange(Math.min(9, customNights + 1))
              }
              className={STEP_BUTTON}
            >
              +
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
