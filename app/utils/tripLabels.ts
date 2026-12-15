import { addDays, fromDateString } from './tripDate';

// 바구니 조건 알약·일정 결과 머리글에 쓰는 날짜·기간 문구.

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

// "12월 20일 (일)"
export function formatKoreanDay(date: Date): string {
  return `${date.getMonth() + 1}월 ${date.getDate()}일 (${WEEKDAYS[date.getDay()]})`;
}

// "12월 20일 (일) – 21일 (월)". 달이 바뀌면 끝 날짜에도 달을 붙인다.
export function formatKoreanTripRange(start: Date, nights: number): string {
  if (nights <= 0) return formatKoreanDay(start);
  const end = addDays(start, nights);
  const endLabel =
    end.getMonth() === start.getMonth() && end.getFullYear() === start.getFullYear()
      ? `${end.getDate()}일 (${WEEKDAYS[end.getDay()]})`
      : formatKoreanDay(end);
  return `${formatKoreanDay(start)} – ${endLabel}`;
}

// "당일치기" / "1박 2일"
export function formatNightsLabel(nights: number): string {
  if (nights <= 0) return '당일치기';
  return `${nights}박 ${nights + 1}일`;
}

// "12.20(일)" — 일정 결과의 짧은 날짜.
export function formatShortDayWithWeekday(date: Date): string {
  return `${date.getMonth() + 1}.${date.getDate()}(${WEEKDAYS[date.getDay()]})`;
}

// "12.20(일) – 12.21(월)"
export function formatShortTripRange(travelDate: string, nights: number | null): string {
  const start = fromDateString(travelDate);
  if (!nights || nights <= 0) return formatShortDayWithWeekday(start);
  return `${formatShortDayWithWeekday(start)} – ${formatShortDayWithWeekday(addDays(start, nights))}`;
}

// 일차 세그먼트 작은 글씨: "12.20 일"
export function formatSegmentDay(travelDate: string, day: number): string {
  const date = addDays(fromDateString(travelDate), day - 1);
  return `${date.getMonth() + 1}.${date.getDate()} ${WEEKDAYS[date.getDay()]}`;
}
