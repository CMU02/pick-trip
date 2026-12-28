"use client";

import { useState } from "react";

import { useBasket } from "@/hooks/useBasket";
import { putBack } from "@/lib/basketEdit";
import { latestBasketItems, useBasketStore } from "@/stores/basketStore";
import { useDamiStore } from "@/stores/damiStore";
import { SESSION_CHECKING, showNotice } from "@/stores/noticeStore";
import { BASKET_BUSY, BASKET_WAITING, type BasketItem } from "@/types/basket";
import type { Content } from "@/types/content";
import { REGIONS } from "@/types/region";

const EDIT_FAILED = "바구니를 바꾸지 못했어요. 다시 시도해 주세요.";
const NOT_RESTORED = "그사이 바구니가 바뀌어 되돌리지 않았어요";

const has = (items: BasketItem[], id: string) =>
  items.some((item) => item.content.id === id);

/** 방금 담거나 뺀 것을 되돌리는 함수. 되돌릴 수 없는 변경이면 null이다. */
function undoOf(before: BasketItem[], id: string): (() => void) | null {
  const after = latestBasketItems();
  const index = before.findIndex((item) => item.content.id === id);
  const isAdded = index === -1;
  if (has(after, id) !== isAdded) return null;
  // 지역을 바꾸며 담으면 있던 곳이 빠진다. 담은 곳만 빼서는 되돌린 것이 아니다.
  const isOthersKept = before.every(
    ({ content }) => content.id === id || has(after, content.id),
  );
  if (isAdded && !isOthersKept) return null;

  const { owner, basketTrip } = useDamiStore.getState();
  return () => {
    const now = useDamiStore.getState();
    // 그사이 로그아웃했으면 앞 회원의 바구니가 되살아난다.
    if (now.owner !== owner) return;
    const items = latestBasketItems();
    let next = items;
    if (isAdded) {
      if (has(items, id)) next = items.filter((item) => item.content.id !== id);
    } else {
      const removed = before[index];
      const { region } = now.basketTrip;
      // 바구니가 빈 뒤에 여행 지역이 바뀌었으면 되돌린 곳이 그 여행과 어긋난다.
      const isOtherTrip =
        items.length === 0 &&
        region !== null &&
        region !== basketTrip.region &&
        region !== removed.content.region;
      if (!isOtherTrip) next = putBack(items, removed, index);
    }
    if (next === items) {
      showNotice(NOT_RESTORED);
      return;
    }
    try {
      useBasketStore.getState().save(next);
      showNotice("되돌렸어요");
    } catch (error) {
      console.warn("[basket] 되돌리기 실패", error);
      showNotice(EDIT_FAILED);
    }
  };
}

/** 장소 하나를 담고 빼는 버튼의 상태와 동작. 다른 지역이면 바꿀지 먼저 묻는다. */
export function useBasketToggle(content: Content) {
  const { items, hydrated: isBasketReady } = useBasket();
  const isTripReady = useDamiStore((s) => s.hydrated);
  const isPending = useDamiStore((s) => s.pending);
  const isAwaitingReply = useDamiStore((s) => s.awaitingReply);
  const toggleBasket = useDamiStore((s) => s.toggleBasket);
  const [isToggling, setIsToggling] = useState(false);

  const inBasket = has(items, content.id);
  // 서버가 지원 지역 밖의 장소를 줄 수도 있다. 그런 곳은 담지 못한다.
  const canAdd = REGIONS.some((region) => region === content.region);
  // 여기서 담는 동안에도 pending이다. 그때까지 막으면 누를 때마다 버튼이 깜빡인다.
  // 처음 불러오는 잠깐도 같은 까닭으로 넣지 않고, 눌렀을 때만 알린다.
  const isBlocked = !inBasket && isPending && !isToggling;

  async function toggle(): Promise<void> {
    if (isToggling) return;
    if (!inBasket) {
      if (!canAdd) return;
      // 누구의 여행인지 모를 때 지역을 저장하면 다른 회원의 여행에 섞인다.
      if (!isTripReady) {
        showNotice(SESSION_CHECKING);
        return;
      }
      if (isPending || !isBasketReady) {
        showNotice(isAwaitingReply ? BASKET_WAITING : BASKET_BUSY);
        return;
      }
    }
    // 다른 탭에서 이미 담았거나 뺐다. 이대로 뒤집으면 누른 것과 반대가 된다. 읽으면서
    // 버튼도 맞춰진다.
    const before = latestBasketItems();
    if (has(before, content.id) !== inBasket) return;
    setIsToggling(true);
    const message = await toggleBasket(content);
    setIsToggling(false);
    if (!message) return;
    const undo = undoOf(before, content.id);
    showNotice(
      message,
      undo ? { label: "되돌리기", onAction: undo } : undefined,
    );
  }

  return { inBasket, canAdd, isBlocked, toggle };
}
