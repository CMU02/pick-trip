import { addDays, fromDateString, toDateString } from '../../../utils/tripDate';

// 날짜선택 부품의 월 달력 계산. 날짜는 모두 로컬 기준 'YYYY-MM-DD' 문자열로 다룬다.

const WEEKDAY_NAMES = ['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일'];

export interface CalendarDay {
  date: string;
  // 이 달의 날인지. 아니면 주를 채우려고 보이는 앞뒤 달의 날이다.
  inMonth: boolean;
}

export const DAY_SIZE = 34;

// 날짜 버튼의 좌우 누름 영역. 44px까지 넓히되, 화면이 좁아 칸이 44px보다 작으면 칸을 넘지 않는다.
export const daySideSlop = (cellWidth: number) =>
  Math.min(5, Math.max(0, (cellWidth - DAY_SIZE) / 2));

export type DayMark = 'single' | 'start' | 'middle' | 'end';

export function monthStart(date: string): string {
  return `${date.slice(0, 7)}-01`;
}

export function shiftMonth(month: string, delta: number): string {
  const start = fromDateString(month);
  return toDateString(new Date(start.getFullYear(), start.getMonth() + delta, 1));
}

// 달을 넘겨도 달력 높이가 바뀌지 않게 늘 6주(42칸)로 그린다.
const WEEKS_PER_MONTH = 6;

// 일요일로 시작하는 6주로 그 달을 덮는다. 첫 주 앞과 남는 뒤 칸은 이웃 달의 날로 채운다.
export function calendarWeeks(month: string): CalendarDay[][] {
  const first = fromDateString(monthStart(month));
  const cursorStart = addDays(first, -first.getDay());
  const weeks: CalendarDay[][] = [];
  for (let offset = 0; offset < WEEKS_PER_MONTH * 7; offset += 7) {
    const week: CalendarDay[] = [];
    for (let day = 0; day < 7; day += 1) {
      const date = addDays(cursorStart, offset + day);
      week.push({ date: toDateString(date), inMonth: date.getMonth() === first.getMonth() });
    }
    weeks.push(week);
  }
  return weeks;
}

export function formatMonthTitle(month: string): string {
  const start = fromDateString(month);
  return `${start.getFullYear()}년 ${start.getMonth() + 1}월`;
}

// 화면 읽기용 날짜 이름. 예: "5월 1일 토요일"
export function dayAccessibilityLabel(date: string): string {
  const day = fromDateString(date);
  return `${day.getMonth() + 1}월 ${day.getDate()}일 ${WEEKDAY_NAMES[day.getDay()]}`;
}

// 달력에서 이 날을 어떻게 강조할지. 끝나는 날을 고르는 중이면 임시 시작일만 표시하고,
// 아니면 지금 여행 날짜 범위(시작·끝·사이)를 표시한다.
export function dayMark(
  date: string,
  selection: {
    pendingStart: string | null;
    tripDate: { startDate: string; nights: number } | null;
  },
): DayMark | null {
  if (selection.pendingStart !== null) return date === selection.pendingStart ? 'single' : null;
  if (!selection.tripDate) return null;
  const { startDate, nights } = selection.tripDate;
  const endDate = toDateString(addDays(fromDateString(startDate), nights));
  if (date === startDate) return nights <= 0 ? 'single' : 'start';
  if (date === endDate) return 'end';
  return date > startDate && date < endDate ? 'middle' : null;
}
