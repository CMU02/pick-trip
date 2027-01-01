import type { ItineraryStop } from '../types/itinerary';
import type { DayRoute } from '../types/route';
import { formatClockWithinDay } from '../utils/basketTimeline';
import { MANUAL_STOP_REASON } from '../utils/reportContent';
import { parseTimeToMinutes } from '../utils/tripDate';

// 빈 날에 처음 장소를 넣을 때 쓰는 하루 시작 시각(게스트 규칙 기반 생성기와 동일한 기준).
export const DEFAULT_DAY_START_MINUTES = 9 * 60;
// 정류지 자신의 체류시간을 못 구할 때(막 추가한 정류지 등) 쓰는 기본값.
const DEFAULT_STOP_DURATION_MINUTES = 60;
// "12:00까지 대기"처럼 방문 시각을 전제로 한 메모. 휴무처럼 날짜만 보는 메모에는 시각이 없다.
const TIME_IN_NOTE = /\d{1,2}:\d{2}/;

function knownStayMinutes(stop: ItineraryStop): number | null {
  if (stop.stayMinutes != null) return stop.stayMinutes;
  const start = parseTimeToMinutes(stop.startTime);
  const end = parseTimeToMinutes(stop.endTime);
  if (start == null || end == null) return null;
  const diff = end - start;
  return diff > 0 ? diff : null;
}

// 그 날의 시작 시각(첫 정류지의 startTime)을 고치기 전 일정에서 뽑는다. 재정렬·삭제 뒤의
// 첫 정류지는 원래 첫 정류지와 달라서, 그 시각을 쓰면 하루의 진짜 시작 시각(dayStartTimes가
// 반영된 값)이 아니게 된다. 시각이 없는 날이면 지어내지 않고 null을 준다.
function dayStartMinutes(stops: ItineraryStop[], day: number): number | null {
  const dayStops = stops.filter((s) => s.day === day);
  for (const stop of dayStops) {
    const minutes = parseTimeToMinutes(stop.startTime);
    if (minutes != null) return minutes;
  }
  if (dayStops.length > 0) return null;
  // 빈 날에 처음 넣을 때. 일정 전체에 시각이 없으면(예전에 저장한 일정) 이 날도 비워 둔다.
  const isUntimed = stops.length > 0 && stops.every((s) => !s.startTime);
  return isUntimed ? null : DEFAULT_DAY_START_MINUTES;
}

// 시각이 바뀌면 시각을 말하는 메모는 틀린 말이 된다. 장소는 같은 날에 남으므로 휴무 메모는 둔다.
function withTimes(stop: ItineraryStop, startTime: string, endTime: string): ItineraryStop {
  if (startTime === stop.startTime && endTime === stop.endTime) return stop;
  const notes = stop.notes?.filter((n) => !TIME_IN_NOTE.test(n));
  return { ...stop, startTime, endTime, notes };
}

function departureMinutes(stop: ItineraryStop): number | null {
  const start = parseTimeToMinutes(stop.startTime);
  if (start == null) return null;
  return start + (knownStayMinutes(stop) ?? DEFAULT_STOP_DURATION_MINUTES);
}

// 하루의 순서를 바꾸거나 추가·삭제한 뒤, 순서가 달라진 곳부터 시각을 다시 매긴다. 그 앞의
// 정류지와 다른 날은 서버가 이동 시간·개장 대기까지 넣어 준 시각이 여전히 맞으므로 두고,
// 다시 매기는 정류지도 머무는 시간은 유지한다. 새 순서의 이동 시간은 경로를 조회해야 알 수
// 있어서 여기서는 넣지 않고 excludesTravel로 표시만 한다(withTravelTimes가 넣는다).
function retimeDay(before: ItineraryStop[], after: ItineraryStop[], day: number): ItineraryStop[] {
  const beforeDay = before.filter((s) => s.day === day);
  const afterDay = after.filter((s) => s.day === day);
  const firstChanged = afterDay.findIndex((s, i) => s.contentId !== beforeDay[i]?.contentId);
  if (firstChanged === -1) return after;

  let cursorMinutes =
    firstChanged === 0
      ? dayStartMinutes(before, day)
      : departureMinutes(afterDay[firstChanged - 1]);
  const retimed = new Map<ItineraryStop, ItineraryStop>();
  for (const stop of afterDay.slice(firstChanged)) {
    const stay = knownStayMinutes(stop);
    if (cursorMinutes == null) {
      const stayMinutes = stay ?? undefined;
      retimed.set(stop, { ...withTimes(stop, '', ''), stayMinutes });
      continue;
    }
    const stayMinutes = stay ?? DEFAULT_STOP_DURATION_MINUTES;
    // 자정을 넘긴 시각은 되감으면 앞 장소보다 이르게 보여서 비운다.
    const startTime = formatClockWithinDay(cursorMinutes) ?? '';
    const endTime = formatClockWithinDay(cursorMinutes + stayMinutes) ?? '';
    retimed.set(stop, {
      ...withTimes(stop, startTime, endTime),
      stayMinutes,
      excludesTravel: true,
    });
    cursorMinutes += stayMinutes;
  }
  return after.map((s) => retimed.get(s) ?? s);
}

function delayTime(time: string, minutes: number): string {
  const base = parseTimeToMinutes(time);
  return base == null ? '' : (formatClockWithinDay(base + minutes) ?? '');
}

// 앱에서 다시 매긴 시각에 이동 시간을 넣는다. 화면의 구간 표시와 같은 경로(useItineraryRoutes)를
// 쓰므로 보이는 이동 시간과 시각이 맞는다. 경로는 순서를 바꾼 뒤 늦게 도착하므로, stops를 고쳐
// 쓰지 않고 보여 주거나 저장할 때마다 계산한다. 모르는 구간은 0분으로 두고, 앱이 다시 매기지
// 않은 시각(서버가 준 값)은 건드리지 않는다.
export function withTravelTimes(
  stops: ItineraryStop[],
  routeByDay: Record<number, DayRoute | null>,
): ItineraryStop[] {
  const lastByDay = new Map<number, { contentId: string; delay: number }>();
  return stops.map((stop) => {
    const previous = lastByDay.get(stop.day);
    let delay = 0;
    if (stop.excludesTravel && previous) {
      const leg = routeByDay[stop.day]?.legs.find(
        (l) => l.fromContentId === previous.contentId && l.toContentId === stop.contentId,
      );
      delay = previous.delay + (leg?.durationMinutes ?? 0);
    }
    lastByDay.set(stop.day, { contentId: stop.contentId, delay });
    if (delay === 0) return stop;
    return withTimes(stop, delayTime(stop.startTime, delay), delayTime(stop.endTime, delay));
  });
}

export function moveStop(
  stops: ItineraryStop[],
  contentId: string,
  direction: 'up' | 'down',
): ItineraryStop[] {
  const day = stops.find((s) => s.contentId === contentId)?.day;
  if (day == null) return stops;
  const dayStops = stops.filter((s) => s.day === day);
  const index = dayStops.findIndex((s) => s.contentId === contentId);
  const targetIndex = direction === 'up' ? index - 1 : index + 1;
  if (index === -1 || targetIndex < 0 || targetIndex >= dayStops.length) return stops;

  const reordered = [...dayStops];
  [reordered[index], reordered[targetIndex]] = [reordered[targetIndex], reordered[index]];

  const otherStops = stops.filter((s) => s.day !== day);
  return retimeDay(
    stops,
    [...otherStops, ...reordered].sort((a, b) => a.day - b.day),
    day,
  );
}

export function removeStop(stops: ItineraryStop[], contentId: string): ItineraryStop[] {
  const target = stops.find((s) => s.contentId === contentId);
  if (!target) return stops;
  return retimeDay(
    stops,
    stops.filter((s) => s.contentId !== contentId),
    target.day,
  );
}

// 혼잡 기반 순서변경 제안을 수락했을 때 쓴다. 같은 날짜(dayIndex) 안에서 두 스톱의 순서만
// 맞바꾼다 — 서버는 제안만 주고 반영은 항상 로컬 stops 순서 변경으로 끝낸다.
export function swapStops(
  stops: ItineraryStop[],
  dayIndex: number,
  contentIdA: string,
  contentIdB: string,
): ItineraryStop[] {
  const dayStops = stops.filter((s) => s.day === dayIndex);
  const indexA = dayStops.findIndex((s) => s.contentId === contentIdA);
  const indexB = dayStops.findIndex((s) => s.contentId === contentIdB);
  if (indexA === -1 || indexB === -1) return stops;

  const reordered = [...dayStops];
  [reordered[indexA], reordered[indexB]] = [reordered[indexB], reordered[indexA]];

  const otherStops = stops.filter((s) => s.day !== dayIndex);
  return retimeDay(
    stops,
    [...otherStops, ...reordered].sort((a, b) => a.day - b.day),
    dayIndex,
  );
}

export function addStop(stops: ItineraryStop[], contentId: string, day: number): ItineraryStop[] {
  const newStop: ItineraryStop = {
    contentId,
    day,
    startTime: '',
    endTime: '',
    reason: MANUAL_STOP_REASON,
    addedByAi: false,
    addedForRest: false,
  };
  return retimeDay(
    stops,
    [...stops, newStop].sort((a, b) => a.day - b.day),
    day,
  );
}
