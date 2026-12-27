import { flushSync } from "react-dom";

import { putBack, undoSwap } from "@/lib/basketEdit";
import { withEulReul } from "@/lib/dami/surfaceRules";
import { latestBasketItems, useBasketStore } from "@/stores/basketStore";
import { useDamiStore } from "@/stores/damiStore";
import { useMapStageStore } from "@/stores/mapStageStore";
import { type Notice, showNotice, useNoticeStore } from "@/stores/noticeStore";
import type { BasketItem } from "@/types/basket";
import type { Content } from "@/types/content";
import type { Region } from "@/types/region";
import type { TalkOwner } from "@/types/talk";

import { focusBasket } from "./basketFocus";
import { rememberRemoved } from "./similarPlace";

const EDIT_FAILED = "바구니를 바꾸지 못했어요. 다시 시도해 주세요.";
const NOT_RESTORED = "그사이 바구니가 바뀌어 되돌리지 않았어요";

type BasketChange = (items: BasketItem[]) => BasketItem[];

// 다른 탭에서 바꾼 것을 덮지 않게, 늘 저장된 바구니를 다시 읽어 고친다.
export function editBasket(change: BasketChange): boolean {
  try {
    useBasketStore.getState().save(change(latestBasketItems()));
    return true;
  } catch (error) {
    console.warn("[basket] 바구니 변경 실패", error);
    showNotice(EDIT_FAILED);
    return false;
  }
}

// 바구니를 바꾼 때의 회원과 여행 지역.
interface Moment {
  owner: TalkOwner;
  region: Region | null;
}

function readMoment(): Moment {
  const { owner, basketTrip } = useDamiStore.getState();
  return { owner, region: basketTrip.region };
}

// 그사이 로그아웃했으면 앞 회원의 바구니가 되살아난다. 바구니가 빈 뒤에 여행 지역이
// 바뀌었으면 되돌린 곳이 그 여행과 어긋난다.
function canRestore(items: BasketItem[], then: Moment): boolean {
  const { owner, region } = readMoment();
  if (owner !== then.owner) return false;
  return (
    latestBasketItems().length > 0 ||
    region === null ||
    region === then.region ||
    items.every((item) => item.content.region === region)
  );
}

// 누른 "되돌리기"는 알림과 함께 사라지므로 되돌아온 줄로 포커스를 옮긴다.
function restore(
  items: BasketItem[],
  then: Moment,
  change: BasketChange,
): void {
  const isAllowed = canRestore(items, then);
  const isEdited = isAllowed && flushSync(() => editBasket(change));
  const ids = new Set(latestBasketItems().map((item) => item.content.id));
  const restored = items.filter((item) => ids.has(item.content.id));
  focusBasket(restored[0]?.content.id);
  // 저장하지 못한 것은 editBasket이 알렸다.
  if (isAllowed && !isEdited) return;
  showNotice(restored.length === items.length ? "되돌렸어요" : NOT_RESTORED);
}

const idsOf = (items: BasketItem[]) =>
  items.map((item) => item.content.id).join(",");

interface Removal {
  item: BasketItem;
  index: number;
  // 빼고 남은 곳들. 되돌릴 때 이대로면 그사이 바뀐 것이 없다.
  leftIds: string;
}

function undoRemoval(
  items: BasketItem[],
  { item, index, leftIds }: Removal,
): BasketItem[] {
  // 처음부터 여러 지역이 섞여 있었으면 putBack이 다른 지역으로 보고 넣지 않는다.
  if (idsOf(items) !== leftIds) return putBack(items, item, index);
  const { isStart: _, ...unmarked } = item;
  const hasStart = items.some((other) => other.isStart);
  return items.toSpliced(index, 0, hasStart ? unmarked : item);
}

// 알림은 하나뿐이라, 되돌릴 수 있는 동안 이어서 뺀 곳은 한 묶음으로 되돌린다.
let group: {
  notice: Notice | null;
  then: Moment;
  removals: Removal[];
} | null = null;

export function removePlace(id: string): void {
  const before = latestBasketItems();
  const index = before.findIndex((item) => item.content.id === id);
  if (index === -1) return;
  const item = before[index];
  const left = before.toSpliced(index, 1);
  const now = readMoment();
  rememberRemoved(item.content);
  if (!flushSync(() => editBasket(() => left))) return;
  useMapStageStore.getState().hover(null);
  // 누르던 버튼이 사라지면 키보드와 낭독기가 화면 처음으로 밀려난다.
  if (document.activeElement === document.body) {
    focusBasket((left[index] ?? left[index - 1])?.content.id);
  }

  const earlier =
    group &&
    group.notice === useNoticeStore.getState().notice &&
    group.then.owner === now.owner
      ? group
      : null;
  const then = earlier?.then ?? now;
  const removals = [
    ...(earlier?.removals ?? []),
    { item, index, leftIds: idsOf(left) },
  ];
  showNotice(
    removals.length > 1
      ? `${removals.length}곳을 뺐어요`
      : `${withEulReul(item.content.name)} 뺐어요`,
    {
      label: "되돌리기",
      onAction: () =>
        restore(
          removals.map((removal) => removal.item),
          then,
          (items) => removals.reduceRight(undoRemoval, items),
        ),
    },
  );
  group = { notice: useNoticeStore.getState().notice, then, removals };
}

export function clearBasket(): void {
  const removed = latestBasketItems();
  const then = readMoment();
  if (!flushSync(() => editBasket(() => []))) return;
  focusBasket();
  showNotice("바구니를 비웠어요", {
    label: "되돌리기",
    onAction: () =>
      restore(removed, then, (items) =>
        // 비어 있으면 통째로 되돌린다. 하나씩 되돌리면 섞여 있던 다른 지역이 빠진다.
        items.length === 0 ? removed : removed.reduce(putBack, items),
      ),
  });
}

export function tellSwapped(old: BasketItem, next: Content): void {
  const then = readMoment();
  showNotice("비슷한 곳으로 바꿨어요", {
    label: "되돌리기",
    onAction: () =>
      restore([old], then, (items) => {
        const undone = undoSwap(items, next.id, old);
        if (undone !== items) rememberRemoved(next);
        return undone;
      }),
  });
}
