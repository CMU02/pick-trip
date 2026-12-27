import type { BasketItem } from "@/types/basket";
import type { Content } from "@/types/content";

// 서버가 받는 범위와 단위.
export const STAY_MIN = 10;
export const STAY_MAX = 480;
export const STAY_STEP = 10;
const STAY_FALLBACK = 60;

export function shownStay(
  item: BasketItem,
  defaultMinutes?: number | null,
): number {
  return item.desiredStayMinutes ?? defaultMinutes ?? STAY_FALLBACK;
}

export function stepStay(shown: number, dir: 1 | -1): number {
  return Math.min(STAY_MAX, Math.max(STAY_MIN, shown + dir * STAY_STEP));
}

const indexOf = (items: BasketItem[], id: string) =>
  items.findIndex((item) => item.content.id === id);

function withoutStart({ isStart: _, ...item }: BasketItem): BasketItem {
  return item;
}

/** 여행을 시작할 곳을 하나만 표시한다. 이미 표시한 곳이면 푼다. */
export function toggleStart(items: BasketItem[], id: string): BasketItem[] {
  if (indexOf(items, id) === -1) return items;
  return items.map((item) => {
    if (item.content.id === id && !item.isStart) {
      return { ...item, isStart: true };
    }
    return item.isStart ? withoutStart(item) : item;
  });
}

/** 그 자리의 장소만 바꾼다. 이미 뺀 곳이거나 새 장소가 담겨 있으면 그대로 둔다. */
export function swapPlace(
  items: BasketItem[],
  id: string,
  next: Content,
): BasketItem[] {
  if (indexOf(items, next.id) !== -1) return items;
  return items.map((item) =>
    item.content.id === id
      ? {
          content: next,
          addedAt: Date.now(),
          priority: item.priority,
          desiredStayMinutes: null,
        }
      : item,
  );
}

// 되돌리는 사이 다른 곳을 출발지로 정했으면 그쪽을 따른다.
function restored(others: BasketItem[], item: BasketItem): BasketItem {
  return others.some((other) => other.isStart) ? withoutStart(item) : item;
}

/** 뺀 곳을 있던 자리에 되돌린다. */
export function putBack(
  items: BasketItem[],
  removed: BasketItem,
  index: number,
): BasketItem[] {
  const { id, region } = removed.content;
  const isOtherRegion =
    items.length > 0 && items.every((item) => item.content.region !== region);
  if (isOtherRegion || indexOf(items, id) !== -1) return items;
  return items.toSpliced(index, 0, restored(items, removed));
}

/** 바꾼 장소를 앞서 있던 곳으로 되돌린다. */
export function undoSwap(
  items: BasketItem[],
  nextId: string,
  old: BasketItem,
): BasketItem[] {
  const index = indexOf(items, nextId);
  if (index === -1 || indexOf(items, old.content.id) !== -1) return items;
  const others = items.toSpliced(index, 1);
  return items.with(index, restored(others, old));
}
