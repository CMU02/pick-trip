"use client";

import { type KeyboardEvent, useRef, useState } from "react";

import { SMALL_BUTTON_CLASS } from "@/components/surfaceStyles";
import type {
  ConditionChange,
  ConditionEditState,
} from "@/lib/dami/conditionEdit";
import type { ConditionChip } from "@/lib/dami/conditions";
import { cn } from "@/lib/utils";
import type { DamiCondition } from "@/types/dami";

import { ConditionEditor } from "./ConditionEditor";

interface ConditionChipsProps {
  chips: ConditionChip[];
  state: ConditionEditState;
  // 바뀐 조건으로 다시 고를 추천이 있는지
  hasPlaces: boolean;
  today: string;
  isDisabled: boolean;
  onApply: (change: ConditionChange) => void;
}

/** 담이가 이번 답에 쓴 조건. 누르면 그 자리에서 고친다. */
export function ConditionChips({
  chips,
  isDisabled,
  onApply,
  ...edit
}: ConditionChipsProps) {
  const [editing, setEditing] = useState<DamiCondition | null>(null);
  const openerRef = useRef<HTMLButtonElement>(null);
  if (chips.length === 0) return null;

  function handleClose() {
    setEditing(null);
    openerRef.current?.focus();
  }

  function handleApply(change: ConditionChange) {
    setEditing(null);
    onApply(change);
  }

  function handleKeyDown(event: KeyboardEvent) {
    if (event.key === "Escape" && editing) handleClose();
  }

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: 칩과 선택지 어디에 포커스가 있어도 Esc로 닫는다
    <div className="flex flex-col gap-2" onKeyDown={handleKeyDown}>
      <ul aria-label="담이가 알아들은 조건" className="flex flex-wrap gap-1.5">
        {chips.map(({ key, label }) => (
          <li key={key} className="min-w-0">
            <button
              type="button"
              aria-label={`${label} 조건 고치기`}
              aria-expanded={editing === key}
              disabled={isDisabled}
              className={cn(
                SMALL_BUTTON_CLASS,
                "aria-expanded:border-primary aria-expanded:text-primary h-auto min-h-8 max-w-full whitespace-normal py-1 disabled:opacity-50 max-md:h-auto max-md:min-h-11 pointer-coarse:h-auto pointer-coarse:min-h-11",
              )}
              onClick={(event) => {
                openerRef.current = event.currentTarget;
                setEditing(editing === key ? null : key);
              }}
            >
              {label}
            </button>
          </li>
        ))}
      </ul>
      {editing && (
        <ConditionEditor
          // 다른 조건으로 옮기면 고르던 취향을 버린다.
          key={editing}
          condition={editing}
          {...edit}
          isDisabled={isDisabled}
          onApply={handleApply}
          onClose={handleClose}
        />
      )}
    </div>
  );
}
