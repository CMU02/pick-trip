"use client";

import { useState } from "react";
import type { Matcher } from "react-day-picker";
import { ko } from "react-day-picker/locale";

import { Calendar } from "@/components/ui/calendar";
import { nextDateSelection } from "@/lib/dami/surfaceRules";
import { dateToKey } from "@/lib/date";
import { cn } from "@/lib/utils";
import type { TripDate } from "@/types/dami";

interface DatePartProps {
  tripDate: TripDate | null;
  today: string;
  disabled: boolean;
  onDate(t: TripDate): void;
}

// "YYYY-MM-DD"를 로컬 날짜로. new Date(문자열)은 UTC로 읽혀 하루가 밀릴 수 있다.
function fromKey(key: string, addDays = 0): Date {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(year, month - 1, day + addDays);
}

function monthOf(key: string): Date {
  const date = fromKey(key);
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

// 첫 누름은 시작일만 잡고, 두 번째 누름에 범위를 한 번 적용한다(nextDateSelection).
export function DatePart({ tripDate, today, disabled, onDate }: DatePartProps) {
  const startDate = tripDate?.startDate ?? null;
  const nights = tripDate?.nights ?? null;
  const [month, setMonth] = useState(() => monthOf(startDate ?? today));
  const [pendingStart, setPendingStart] = useState<string | null>(null);

  // 막히거나 날짜가 밖에서 바뀌면 임시 시작일을 버리고, 바뀐 날짜의 달을 보여 준다.
  const [seen, setSeen] = useState({ disabled, startDate, nights, today });
  if (
    seen.disabled !== disabled ||
    seen.startDate !== startDate ||
    seen.nights !== nights ||
    seen.today !== today
  ) {
    const dateChanged = seen.startDate !== startDate || seen.nights !== nights;
    setSeen({ disabled, startDate, nights, today });
    setPendingStart(null);
    if (dateChanged && startDate !== null) setMonth(monthOf(startDate));
  }

  const handleTapDay = (date: Date) => {
    const next = nextDateSelection(pendingStart, dateToKey(date), today);
    setPendingStart(next.pendingStart);
    if (next.apply) onDate(next.apply);
  };

  const selected = pendingStart
    ? { from: fromKey(pendingStart), to: undefined }
    : tripDate
      ? {
          from: fromKey(tripDate.startDate),
          to: fromKey(tripDate.startDate, tripDate.nights),
        }
      : undefined;

  // 30박을 넘는 날도 막지 않는다. 누르면 새 시작일이 된다(nextDateSelection).
  const past: Matcher = { before: fromKey(today) };

  const hint = pendingStart
    ? "끝나는 날을 눌러 주세요"
    : tripDate
      ? "바꾸려면 시작일을 다시 눌러 주세요"
      : "시작일을 눌러 주세요";

  return (
    <div className="flex flex-col gap-2">
      <div className="overflow-hidden rounded-[10px] border">
        <Calendar
          mode="range"
          locale={ko}
          showOutsideDays={false}
          today={fromKey(today)}
          month={month}
          onMonthChange={setMonth}
          startMonth={monthOf(today)}
          disableNavigation={disabled}
          disabled={disabled ? true : past}
          selected={selected}
          onSelect={(_range, tapped) => handleTapDay(tapped)}
          classNames={{ root: "w-full" }}
          // 날짜 칸은 대화 폭을 7등분하고, 높이만 모바일 44px·그 위 36px로 둔다.
          modifiers={{ past }}
          modifiersClassNames={{ past: "past" }}
          className={cn(
            "w-full p-2 [--cell-radius:8px] [--cell-size:--spacing(11)] [&_td]:aspect-auto [&_td_button]:aspect-auto [&_td_button]:h-11 [&_td_button]:min-h-11 [&_td_button]:min-w-0 md:[&_td_button]:h-9 md:[&_td_button]:min-h-9",
            // 막힌 동안에도 달력 전체가 흐려지지 않게 하고, 지난 날의 흐림만 남긴다.
            disabled &&
              "[&_td:not(.past)]:opacity-100 [&_td_button]:opacity-100",
          )}
        />
      </div>
      <p className="text-[13px] text-muted-foreground" aria-live="polite">
        {hint}
      </p>
    </div>
  );
}
