"use client";

import { useEffect, useRef, useState } from "react";

import { DatePart } from "@/components/DatePart";
import { SMALL_BUTTON_CLASS } from "@/components/surfaceStyles";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import {
  CONDITION_TITLES,
  type ConditionChange,
  type ConditionEditState,
  conditionOptions,
  conditionRemoval,
  dateChange,
  styleChange,
} from "@/lib/dami/conditionEdit";
import { cn } from "@/lib/utils";
import type { DamiCondition, DamiStyle } from "@/types/dami";
import { COMPANION_CONDITION_LABELS } from "@/types/travel-condition";

const STYLES: DamiStyle[] = [
  "LESS_WALKING",
  "NATURE_FOCUSED",
  "EXPERIENCE_FOCUSED",
  "FOOD_FOCUSED",
  "INDOOR_NEEDED",
];

interface ConditionEditorProps {
  condition: DamiCondition;
  state: ConditionEditState;
  hasPlaces: boolean;
  today: string;
  isDisabled: boolean;
  onApply: (change: ConditionChange) => void;
  // 바꿀 것이 없는 선택지를 눌렀을 때도 부른다.
  onClose: () => void;
}

/** 조건 하나를 고친다. 직접 바꾸지 않고 바꿀 내용만 넘긴다. */
export function ConditionEditor({
  condition,
  state,
  hasPlaces,
  today,
  isDisabled,
  onApply,
  onClose,
}: ConditionEditorProps) {
  const { trip } = state;
  const boxRef = useRef<HTMLFieldSetElement>(null);
  const [styles, setStyles] = useState(trip.styles);
  const removal = conditionRemoval(condition, state);

  // 칩이 대화 맨 아래에 있으면 선택지가 가려진 채 열린다.
  useEffect(() => {
    boxRef.current?.scrollIntoView?.({ block: "nearest" });
  }, []);

  const pick = (change: ConditionChange | null) =>
    change ? onApply(change) : onClose();

  function toggleStyle(style: DamiStyle) {
    setStyles(
      styles.includes(style)
        ? styles.filter((picked) => picked !== style)
        : [...styles, style],
    );
  }

  function renderBody() {
    if (condition === "TRIP_DATE") {
      return (
        <DatePart
          tripDate={trip.tripDate}
          today={today}
          disabled={isDisabled}
          onDate={(next) => pick(dateChange(next, trip.tripDate, hasPlaces))}
        />
      );
    }
    if (condition === "STYLES") {
      return (
        <>
          <Options>
            {STYLES.map((style) => (
              <Option
                key={style}
                label={COMPANION_CONDITION_LABELS[style]}
                isSelected={styles.includes(style)}
                isDisabled={isDisabled}
                onPick={() => toggleStyle(style)}
              />
            ))}
          </Options>
          <Button
            className="self-start rounded-lg"
            disabled={isDisabled}
            onClick={() => pick(styleChange(styles, trip.styles))}
          >
            이대로 다시 고르기
          </Button>
        </>
      );
    }
    return (
      <Options>
        {conditionOptions(condition, state).map((option) => (
          <Option
            key={option.key}
            label={option.label}
            isSelected={option.isSelected}
            isDisabled={isDisabled}
            onPick={() => pick(option.change)}
          />
        ))}
      </Options>
    );
  }

  return (
    <fieldset
      ref={boxRef}
      aria-label={CONDITION_TITLES[condition]}
      className="flex min-w-0 scroll-my-3 flex-col gap-3 rounded-[10px] border border-border bg-background p-3 text-sm"
    >
      <div className="-mt-1 -mr-1 flex items-center justify-between gap-2">
        <p className="font-semibold leading-5">{CONDITION_TITLES[condition]}</p>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="조건 고치기 닫기"
          className="text-muted-foreground md:min-h-8 md:min-w-8 pointer-coarse:min-h-11 pointer-coarse:min-w-11"
          onClick={onClose}
        >
          <Icon name="close" size={16} />
        </Button>
      </div>
      {renderBody()}
      {removal && (
        <Button
          variant="link"
          className="-my-1 self-start px-0 text-muted-foreground underline"
          disabled={isDisabled}
          onClick={() => onApply(removal)}
        >
          이 조건 빼기
        </Button>
      )}
    </fieldset>
  );
}

function Options({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap gap-1.5">{children}</div>;
}

interface OptionProps {
  label: string;
  isSelected: boolean;
  isDisabled: boolean;
  onPick: () => void;
}

function Option({ label, isSelected, isDisabled, onPick }: OptionProps) {
  return (
    <button
      type="button"
      aria-pressed={isSelected}
      disabled={isDisabled}
      className={cn(
        SMALL_BUTTON_CLASS,
        "aria-pressed:border-primary aria-pressed:text-primary disabled:opacity-50",
      )}
      onClick={onPick}
    >
      {isSelected && <Icon name="check" size={14} />}
      {label}
    </button>
  );
}
