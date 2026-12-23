"use client";

import { SMALL_BUTTON_CLASS } from "@/components/surfaceStyles";
import { cn } from "@/lib/utils";
import {
  COMPANION_CONDITIONS,
  type CompanionCondition,
} from "@/types/travel-condition";

interface CompanionSelectorProps {
  value: CompanionCondition[];
  onChange: (value: CompanionCondition[]) => void;
}

export function CompanionSelector({ value, onChange }: CompanionSelectorProps) {
  function toggle(condition: CompanionCondition) {
    if (value.includes(condition)) {
      onChange(value.filter((c) => c !== condition));
    } else {
      onChange([...value, condition]);
    }
  }

  return (
    <div className="flex flex-wrap gap-2">
      {COMPANION_CONDITIONS.map((c) => {
        const selected = value.includes(c.value);
        return (
          <button
            key={c.value}
            type="button"
            aria-pressed={selected}
            onClick={() => toggle(c.value)}
            className={cn(
              SMALL_BUTTON_CLASS,
              "h-10 text-sm",
              selected && "border-foreground bg-accent font-semibold",
            )}
          >
            {c.label}
          </button>
        );
      })}
    </div>
  );
}
