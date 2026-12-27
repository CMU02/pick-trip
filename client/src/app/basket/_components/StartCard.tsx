import { useId, useState } from "react";

import { FOCUS_CLASS } from "@/components/surfaceStyles";
import { parseDateKey } from "@/lib/dami/actions";
import { dateToKey } from "@/lib/date";
import { buildDayStartTimeOptions } from "@/lib/dayStartTime";
import { formatDayDate, minutesToTime, timeToMinutes } from "@/lib/itinerary";
import { cn } from "@/lib/utils";
import type { TripDate } from "@/types/dami";
import {
  ALL_TRAVEL_MODES,
  DAY_START_TIME_MAX,
  DAY_START_TIME_MIN,
  TRAVEL_MODE_LABELS,
  type TravelMode,
} from "@/types/itinerary";

import { StepButton } from "./StayStepper";
import { ChoiceChip } from "./TripConditions";

export const DEFAULT_START_TIME = "09:00";
const STEP_MINUTES = 30;
const OPTIONS = buildDayStartTimeOptions(
  DAY_START_TIME_MIN,
  DAY_START_TIME_MAX,
);

function stepTime(time: string, dir: 1 | -1): string {
  const next = (timeToMinutes(time) ?? 0) + dir * STEP_MINUTES;
  if (next < (timeToMinutes(DAY_START_TIME_MIN) ?? 0)) {
    return DAY_START_TIME_MIN;
  }
  if (next > (timeToMinutes(DAY_START_TIME_MAX) ?? 0)) {
    return DAY_START_TIME_MAX;
  }
  return minutesToTime(next);
}

function dateLabel(tripDate: TripDate | null, day: number): string {
  const start = tripDate && parseDateKey(tripDate.startDate);
  if (!start) return "날짜를 고르면 보여요";
  start.setDate(start.getDate() + day - 1);
  return formatDayDate(dateToKey(start)) ?? "";
}

interface StartCardProps {
  tripDate: TripDate | null;
  // 날마다의 출발 시각. [0]이 첫째 날이고, 정하지 않은 날은 null이다.
  times: (string | null)[];
  travelModes: TravelMode[];
  isBlocked: boolean;
  onTime: (day: number, time: string) => void;
  onToggleMode: (mode: TravelMode) => void;
}

export function StartCard({
  tripDate,
  times,
  travelModes,
  isBlocked,
  onTime,
  onToggleMode,
}: StartCardProps) {
  const headingId = useId();
  const modesId = useId();
  const days = times.map((time, index) => ({ day: index + 1, time }));

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-4">
      <h2 id={headingId} className="text-base leading-6 font-semibold">
        출발
      </h2>

      <ul className="flex flex-col">
        {days.map(({ day, time }) => (
          <StartRow
            key={day}
            day={day}
            dateText={dateLabel(tripDate, day)}
            time={time ?? DEFAULT_START_TIME}
            // 첫째 날의 시각은 담이와 함께 정하는 조건이다.
            isFaded={isBlocked && day === 1}
            onTime={(next) => onTime(day, next)}
          />
        ))}
      </ul>

      <div className="flex flex-col gap-1.5">
        <p id={modesId} className="text-[13px] text-muted-foreground">
          이동 수단
        </p>
        {/* biome-ignore lint/a11y/useSemanticElements: 이름만 붙이는 버튼 묶음이라 fieldset의 모양이 필요 없다 */}
        <div role="group" aria-labelledby={modesId} className="flex gap-1.5">
          {ALL_TRAVEL_MODES.map((mode) => (
            <ChoiceChip
              key={mode}
              label={TRAVEL_MODE_LABELS[mode]}
              isSelected={travelModes.includes(mode)}
              isFaded={isBlocked}
              onPress={() => onToggleMode(mode)}
            />
          ))}
        </div>
      </div>
    </section>
  );
}

interface StartRowProps {
  day: number;
  dateText: string;
  time: string;
  isFaded: boolean;
  onTime: (time: string) => void;
}

function StartRow({ day, dateText, time, isFaded, onTime }: StartRowProps) {
  const label = `${day}일차 출발 시각`;
  const earlier = stepTime(time, -1);
  const later = stepTime(time, 1);
  // 버튼으로 옮긴 시각. 담이가 바꾼 것까지 읽지 않게 누른 것만 적어 둔다.
  const [steppedTo, setSteppedTo] = useState<string | null>(null);
  // 담이는 30분에 맞지 않는 시각도 정한다.
  const options = OPTIONS.includes(time)
    ? OPTIONS
    : [...OPTIONS, time].sort((a, b) => a.localeCompare(b));

  function step(next: string) {
    if (next === time) return;
    setSteppedTo(next);
    onTime(next);
  }

  return (
    <li className="flex items-center justify-between gap-3 border-t py-2 first:border-t-0 first:pt-0">
      <div className="min-w-0">
        <p className="text-sm font-medium">{day}일차 출발</p>
        <p className="text-[13px] text-muted-foreground">{dateText}</p>
        <p aria-live="polite" className="sr-only">
          {steppedTo === time && `${day}일차 ${time} 출발`}
        </p>
      </div>
      <div className="flex flex-none items-center gap-1">
        <StepButton
          label={`${label} 30분 앞당기기`}
          isFaded={isFaded || earlier === time}
          onPress={() => step(earlier)}
        >
          −
        </StepButton>
        <select
          aria-label={label}
          aria-disabled={isFaded || undefined}
          value={time}
          onChange={(event) => onTime(event.target.value)}
          className={cn(
            FOCUS_CLASS,
            "h-8 w-[84px] cursor-pointer rounded-md bg-background text-center text-base font-medium tabular-nums hover:bg-accent aria-disabled:opacity-50 max-md:h-11 md:text-sm pointer-coarse:h-11",
          )}
        >
          {options.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
        <StepButton
          label={`${label} 30분 늦추기`}
          isFaded={isFaded || later === time}
          onPress={() => step(later)}
        >
          +
        </StepButton>
      </div>
    </li>
  );
}
