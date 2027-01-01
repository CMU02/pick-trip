import { minutesToTime, stayMinutes, timeToMinutes } from "@/lib/itinerary";
import { clock, withTimes } from "@/lib/itineraryTravel";
import type { Content } from "@/types/content";
import type { Day, Item } from "@/types/itinerary";

const DEFAULT_START = 9 * 60;
const DEFAULT_STAY = 60;
const LAST_TIME = minutesToTime(24 * 60 - 1);
/** 사람이 더한 곳에 적는 이유. */
export const ADDED_REASON = "직접 더한 장소예요.";

/**
 * 고친 날의 시각을 순서가 달라진 곳부터 다시 흘려 보낸다. before는 고치기 전의 날이다.
 * 고친 뒤의 첫 장소가 갖고 있던 시각은 그날의 시작이 아니다. 그 앞은 서버가 이동 시간까지
 * 넣어 준 시각이 여전히 맞아 둔다. 새 순서의 이동 시간은 길을 찾아야 알 수 있어 여기서는
 * excludesTravel로 표시만 한다.
 */
export function reflowDay(before: Day, items: Item[]): Day {
  const cleared = {
    ...before,
    totalTravelMinutes: null,
    totalTravelKm: null,
    // 이동 거리와 끝나는 시각을 말하는 문장뿐이라 고친 날에는 맞지 않는다.
    dayNotes: undefined,
  };
  // 시각이 빈 곳이 앞에 있으면 거기서부터 매긴다. 앱은 자정을 넘긴 곳의 시각을 비운다.
  const from = items.findIndex(
    (item, i) =>
      item.contentId !== before.items[i]?.contentId ||
      !item.startTime ||
      !item.endTime,
  );
  if (from === -1) {
    return {
      ...cleared,
      items: items.map((item, order) => ({ ...item, order })),
    };
  }
  let cursor =
    timeToMinutes(
      from === 0 ? before.items[0]?.startTime : items[from - 1].endTime,
    ) ?? DEFAULT_START;
  return {
    ...cleared,
    items: items.map((item, order) => {
      if (order < from) return { ...item, order };
      const startTime = clock(cursor);
      cursor += stayMinutes(item.startTime, item.endTime) ?? DEFAULT_STAY;
      return {
        ...withTimes(item, startTime, clock(cursor)),
        order,
        // 앞 장소에서 오는 길의 값이라 순서가 바뀌면 틀린다.
        elevationGainMeters: undefined,
        inclinePenaltyMinutes: undefined,
        excludesTravel: true,
      };
    }),
  };
}

function editDay(days: Day[], dayId: string, edit: (day: Day) => Day): Day[] {
  return days.map((day) => (day.dayId === dayId ? edit(day) : day));
}

// 어느 한 곳이라도 없으면 그날을 그대로 둔다.
function swapAt(day: Day, a: number, b: number): Day {
  const { items } = day;
  if (!items[a] || !items[b]) return day;
  return reflowDay(day, items.with(a, items[b]).with(b, items[a]));
}

export function swapItems(
  days: Day[],
  dayIndex: number,
  contentIdA: string,
  contentIdB: string,
): Day[] {
  return days.map((day) => {
    if (day.dayIndex !== dayIndex) return day;
    const indexOf = (id: string) =>
      day.items.findIndex((item) => item.contentId === id);
    return swapAt(day, indexOf(contentIdA), indexOf(contentIdB));
  });
}

export function moveItem(
  days: Day[],
  dayId: string,
  itemId: string,
  dir: "up" | "down",
): Day[] {
  return editDay(days, dayId, (day) => {
    const index = day.items.findIndex((item) => item.itemId === itemId);
    if (index === -1) return day;
    return swapAt(day, index, dir === "up" ? index - 1 : index + 1);
  });
}

export function removeItem(days: Day[], dayId: string, itemId: string): Day[] {
  return editDay(days, dayId, (day) =>
    reflowDay(
      day,
      day.items.filter((item) => item.itemId !== itemId),
    ),
  );
}

export function togglePinned(
  days: Day[],
  dayId: string,
  itemId: string,
): Day[] {
  return editDay(days, dayId, (day) => ({
    ...day,
    items: day.items.map((item) =>
      item.itemId === itemId ? { ...item, pinned: !item.pinned } : item,
    ),
  }));
}

/** 자리와 고정, 머무는 시간은 잇는다. 이유와 메모는 앞 장소의 것이라 버린다. */
export function replaceItem(
  days: Day[],
  dayId: string,
  itemId: string,
  next: Content,
): Day[] {
  return editDay(days, dayId, (day) =>
    reflowDay(
      day,
      day.items.map((item) =>
        item.itemId === itemId
          ? {
              itemId,
              contentId: next.id,
              title: next.name,
              order: item.order,
              reason: "",
              pinned: item.pinned,
              startTime: item.startTime,
              endTime: item.endTime,
            }
          : item,
      ),
    ),
  );
}

export function addItem(
  days: Day[],
  dayId: string,
  content: Content,
  itemId: string,
): Day[] {
  return editDay(days, dayId, (day) =>
    reflowDay(day, [
      ...day.items,
      {
        itemId,
        contentId: content.id,
        title: content.name,
        order: day.items.length,
        reason: ADDED_REASON,
        pinned: false,
      },
    ]),
  );
}

/** 서버는 장소가 없는 날을 저장하지 않는다. 여행 일수만큼 빈 날을 채워 보인다. */
export function withEmptyDays(days: Day[], nights: number | null): Day[] {
  if (nights === null) return days;
  const known = new Set(days.map((day) => day.dayIndex));
  const missing = Array.from({ length: nights + 1 }, (_, i) => i + 1)
    .filter((dayIndex) => !known.has(dayIndex))
    .map(
      (dayIndex): Day => ({
        dayId: `empty-day-${dayIndex}`,
        dayIndex,
        items: [],
      }),
    );
  return [...days, ...missing].sort((a, b) => a.dayIndex - b.dayIndex);
}

/** 자정에 잘려 정한 시간보다 짧아진 곳. wanted는 contentId마다 정한 시간(분)이다. */
export function clippedStays(
  days: Day[],
  wanted: Record<string, number>,
): { title: string; lostMinutes: number }[] {
  return days
    .flatMap((day) => day.items)
    .flatMap(({ contentId, title, startTime, endTime }) => {
      const minutes = wanted[contentId];
      if (!minutes || !startTime || endTime !== LAST_TIME) return [];
      const lostMinutes = minutes - (stayMinutes(startTime, endTime) ?? 0);
      return lostMinutes > 0 ? [{ title, lostMinutes }] : [];
    });
}
