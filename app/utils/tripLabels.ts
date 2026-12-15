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

// 지금 보이는 일정을 실제로 만든 쪽. ai: 서버 AI 생성 결과, preview: 게스트용 앱 안 규칙 기반 예시.
export type ItinerarySource = 'ai' | 'preview';

// 일정 결과 머리글 한 줄. 게스트가 만든 예시 일정은 저장·공유 버튼으로 로그인하고 돌아와도 그대로
// 남으므로, 로그인 여부가 아니라 실제 생성 출처로 문구를 고른다. null은 출처를 모르는 경우(생성을
// 거치지 않고 넘겨받은 일정)라 AI·예시 어느 쪽이라고도 말하지 않는다.
export function formatItinerarySourceLabel(
  source: ItinerarySource | null,
  stopCount: number,
): string {
  if (stopCount <= 0) return '일정에 남은 장소가 없어요';
  if (source === 'ai') return `${stopCount}곳을 AI가 일정으로 이었어요`;
  if (source === 'preview') return '담은 곳으로 만든 예시 일정이에요';
  return `${stopCount}곳으로 만든 일정이에요`;
}
