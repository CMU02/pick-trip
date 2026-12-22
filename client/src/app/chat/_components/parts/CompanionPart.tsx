"use client";

import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { DamiCompanion } from "@/types/dami";
import { COMPANION_CONDITION_LABELS } from "@/types/travel-condition";

interface CompanionPartProps {
  value: DamiCompanion | null;
  options: DamiCompanion[];
  disabled: boolean;
  onCompanion(c: DamiCompanion): void;
}

export function CompanionPart({
  value,
  options,
  disabled,
  onCompanion,
}: CompanionPartProps) {
  return (
    <div className="flex flex-col gap-2">
      <p className="font-semibold text-sm">누구와 가세요?</p>
      <ToggleGroup
        type="single"
        variant="outline"
        aria-label="누구와 가세요?"
        className="w-full flex-wrap"
        value={value ?? ""}
        disabled={disabled}
        // 고른 것을 다시 누르면 빈 값이 온다. 해제는 하지 않는다.
        onValueChange={(next) => {
          const picked = options.find((option) => option === next);
          if (picked) onCompanion(picked);
        }}
      >
        {options.map((option) => (
          <ToggleGroupItem
            key={option}
            value={option}
            className="min-h-11 rounded-lg disabled:opacity-100 data-[state=on]:border-foreground data-[state=on]:font-semibold md:h-8 md:min-h-8"
          >
            {COMPANION_CONDITION_LABELS[option]}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  );
}
