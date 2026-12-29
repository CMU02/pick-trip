import { type ReactNode, type RefObject, useId, useRef } from "react";

import { DatePart } from "@/components/DatePart";
import { FOCUS_CLASS, SMALL_BUTTON_CLASS } from "@/components/surfaceStyles";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { formatTripDays, sortStyles } from "@/lib/dami/conditions";
import { formatDuration } from "@/lib/itinerary";
import { cn } from "@/lib/utils";
import type {
  DamiCompanion,
  DamiStep,
  DamiStyle,
  DamiTrip,
} from "@/types/dami";
import { COMPANION_CONDITION_LABELS } from "@/types/travel-condition";

const COMPANIONS: DamiCompanion[] = [
  "WITH_KIDS",
  "WITH_PARENTS",
  "WHOLE_FAMILY",
];
const STYLES: DamiStyle[] = [
  "LESS_WALKING",
  "NATURE_FOCUSED",
  "EXPERIENCE_FOCUSED",
  "FOOD_FOCUSED",
  "INDOOR_NEEDED",
];

interface ChoiceChipProps {
  label: string;
  isSelected: boolean;
  isFaded?: boolean;
  onPress: () => void;
}

/** 대화 화면의 선택지와 같은 모양. 흐릴 때도 눌러서 까닭을 알 수 있다. */
export function ChoiceChip({
  label,
  isSelected,
  isFaded = false,
  onPress,
}: ChoiceChipProps) {
  return (
    <button
      type="button"
      aria-pressed={isSelected}
      aria-disabled={isFaded || undefined}
      className={cn(
        SMALL_BUTTON_CLASS,
        "shadow-none aria-disabled:opacity-50 aria-pressed:border-primary aria-pressed:text-primary",
      )}
      onClick={onPress}
    >
      {isSelected && <Icon name="check" size={14} />}
      {label}
    </button>
  );
}

function Choices({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <p id={id} className="text-[13px] text-muted-foreground">
        {title}
      </p>
      {/* biome-ignore lint/a11y/useSemanticElements: 이름만 붙이는 버튼 묶음이라 fieldset의 모양이 필요 없다 */}
      <div role="group" aria-labelledby={id} className="flex flex-wrap gap-1.5">
        {children}
      </div>
    </div>
  );
}

interface TripConditionsProps {
  trip: DamiTrip;
  today: string;
  isBlocked: boolean;
  isCalendarOpen: boolean;
  calendarRef: RefObject<HTMLElement | null>;
  onCalendarChange: (isOpen: boolean) => void;
  // 바꾸지 못했으면 false다.
  onChange: (steps: DamiStep[]) => Promise<boolean>;
}

export function TripConditions({
  trip,
  today,
  isBlocked,
  isCalendarOpen,
  calendarRef,
  onCalendarChange,
  onChange,
}: TripConditionsProps) {
  const headingId = useId();
  const calendarId = useId();
  const dateButtonRef = useRef<HTMLButtonElement>(null);
  const { tripDate, companion, companionNote, styles } = trip;

  async function changeDate(step: DamiStep) {
    if (!(await onChange([step]))) return;
    onCalendarChange(false);
    dateButtonRef.current?.focus();
  }

  const clearCompanion = () =>
    onChange([{ kind: "companion", companion: null }]);

  const toggleStyle = (style: DamiStyle) =>
    onChange([
      {
        kind: "styles",
        styles: styles.includes(style)
          ? styles.filter((picked) => picked !== style)
          : sortStyles([...styles, style]),
      },
    ]);

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-4">
      <h2 id={headingId} className="text-base leading-6 font-semibold">
        여행 조건
      </h2>

      <div className="flex flex-col items-start gap-1.5">
        <p className="text-[13px] text-muted-foreground">날짜</p>
        <button
          ref={dateButtonRef}
          type="button"
          aria-expanded={isCalendarOpen}
          aria-controls={isCalendarOpen ? calendarId : undefined}
          aria-disabled={isBlocked || undefined}
          className={cn(
            SMALL_BUTTON_CLASS,
            "text-sm shadow-none aria-disabled:opacity-50",
          )}
          onClick={() => onCalendarChange(!isCalendarOpen)}
        >
          <Icon name="calendar" size={16} className="text-muted-foreground" />
          {tripDate
            ? `${formatTripDays(tripDate)} · ${formatDuration(tripDate.nights)}`
            : "날짜를 골라 주세요"}
        </button>
        {isCalendarOpen && (
          <section
            ref={calendarRef}
            id={calendarId}
            aria-label="여행 날짜 고르기"
            tabIndex={-1}
            className={cn(
              FOCUS_CLASS,
              "mt-1 w-full max-w-[420px] rounded-[10px]",
              isBlocked && "opacity-50",
            )}
          >
            <DatePart
              tripDate={tripDate}
              today={today}
              disabled={false}
              onDate={(next) =>
                changeDate({ kind: "tripDate", tripDate: next })
              }
            />
            {tripDate && (
              <Button
                variant="link"
                aria-disabled={isBlocked || undefined}
                className="px-0 text-muted-foreground underline"
                onClick={() => changeDate({ kind: "clearTripDate" })}
              >
                날짜 비우기
              </Button>
            )}
          </section>
        )}
      </div>

      <Choices title="누구와">
        {companionNote && !companion && (
          <ChoiceChip
            label={companionNote}
            isSelected
            isFaded={isBlocked}
            onPress={clearCompanion}
          />
        )}
        {COMPANIONS.map((value) => (
          <ChoiceChip
            key={value}
            label={COMPANION_CONDITION_LABELS[value]}
            isSelected={companion === value}
            isFaded={isBlocked}
            onPress={() =>
              companion === value
                ? clearCompanion()
                : onChange([{ kind: "companion", companion: value }])
            }
          />
        ))}
      </Choices>

      <Choices title="여행 스타일">
        {STYLES.map((style) => (
          <ChoiceChip
            key={style}
            label={COMPANION_CONDITION_LABELS[style]}
            isSelected={styles.includes(style)}
            isFaded={isBlocked}
            onPress={() => toggleStyle(style)}
          />
        ))}
      </Choices>
    </section>
  );
}
