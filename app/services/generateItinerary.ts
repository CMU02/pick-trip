import type { Itinerary, ItineraryStop } from '../types/itinerary';
import type { Priority } from '../types/priority';
import { formatClockWithinDay } from '../utils/basketTimeline';
import { defaultStayMinutes } from '../utils/stayDuration';
import { parseTimeToMinutes } from '../utils/tripDate';
import { DEFAULT_DAY_START_MINUTES } from './scheduleActions';

interface GenerateItineraryInput {
  selectedIds: string[];
  priorities: Record<string, Priority>;
  totalDays: number;
  // 바구니에서 정한 머무는 시간(분). 정하지 않은 곳은 null이거나 없다.
  stayMinutes?: Record<string, number | null>;
  // 장소의 기본 머무는 시간 문구(Content.stayDuration).
  stayDurations?: Record<string, string | null>;
  // 일차별 출발 시각("HH:mm"). 키는 일차 번호(1부터).
  dayStartTimes?: Record<number, string>;
}

const PRIORITY_WEIGHT: Record<Priority, number> = { must: 0, good: 1, optional: 2 };

// 웹 버전과 동일한 문구 — 실제 AI가 배치 이유를 판단한 것처럼 보이면 안 되므로, 우선순위
// 기반 규칙으로 만든 "미리보기"라는 걸 모든 스탑에 그대로 밝힌다.
const PREVIEW_REASON = '담아주신 콘텐츠를 기반으로 만든 미리보기 일정입니다.';

// 로그인 없이도 일정을 만들 수 있도록, 서버 AI 호출 없이 프론트에서 우선순위 기반으로
// 담은 콘텐츠를 정렬·배치하는 간단한 규칙 기반 생성기. 저장/공유/수정 시점에만 로그인이 필요하다.
// 시각은 바구니 "예상 시간표"와 같게 머무는 시간만 잇는다(이동 시간은 모르므로 지어내지 않는다).
export function generateItinerary({
  selectedIds,
  priorities,
  totalDays,
  stayMinutes = {},
  stayDurations = {},
  dayStartTimes = {},
}: GenerateItineraryInput): Itinerary {
  const ordered = [...selectedIds].sort(
    (a, b) => PRIORITY_WEIGHT[priorities[a] ?? 'good'] - PRIORITY_WEIGHT[priorities[b] ?? 'good'],
  );

  const days = Math.max(1, totalDays);
  const clockByDay = new Map<number, number>();
  const stops: ItineraryStop[] = ordered.map((contentId, index) => {
    // 4곳 3일이면 2·1·1이다. 날보다 적게 담았으면 앞날부터 한 곳씩 놓는다.
    const day = Math.floor((index * days) / Math.max(ordered.length, days)) + 1;
    const start =
      clockByDay.get(day) ??
      parseTimeToMinutes(dayStartTimes[day] ?? '') ??
      DEFAULT_DAY_START_MINUTES;
    const stay = stayMinutes[contentId] ?? defaultStayMinutes(stayDurations[contentId] ?? null);
    clockByDay.set(day, start + stay);

    return {
      contentId,
      day,
      startTime: formatClockWithinDay(start) ?? '',
      endTime: formatClockWithinDay(start + stay) ?? '',
      stayMinutes: stay,
      reason: PREVIEW_REASON,
      addedByAi: false,
      addedForRest: false,
    };
  });

  return { totalDays: days, stops };
}
