"use client";

import { useState } from "react";

import { useBasket } from "@/hooks/useBasket";
import { latestBasketItems } from "@/stores/basketStore";
import { useDamiStore } from "@/stores/damiStore";
import { showNotice } from "@/stores/noticeStore";
import { BASKET_BUSY, BASKET_WAITING } from "@/types/basket";
import type { Content } from "@/types/content";
import { REGIONS } from "@/types/region";

/** 장소 하나를 담고 빼는 버튼의 상태와 동작. 다른 지역이면 바꿀지 먼저 묻는다. */
export function useBasketToggle(content: Content) {
  const { items, hydrated: isBasketReady } = useBasket();
  const isTripReady = useDamiStore((s) => s.hydrated);
  const isPending = useDamiStore((s) => s.pending);
  const isAwaitingReply = useDamiStore((s) => s.awaitingReply);
  const toggleBasket = useDamiStore((s) => s.toggleBasket);
  const [isToggling, setIsToggling] = useState(false);

  const inBasket = items.some((item) => item.content.id === content.id);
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
      if (isPending || !isBasketReady || !isTripReady) {
        showNotice(isAwaitingReply ? BASKET_WAITING : BASKET_BUSY);
        return;
      }
    }
    // 다른 탭에서 이미 담았거나 뺐다. 이대로 뒤집으면 누른 것과 반대가 된다. 읽으면서
    // 버튼도 맞춰진다.
    const isStillIn = latestBasketItems().some(
      (item) => item.content.id === content.id,
    );
    if (isStillIn !== inBasket) return;
    setIsToggling(true);
    const message = await toggleBasket(content);
    setIsToggling(false);
    if (message) showNotice(message);
  }

  return { inBasket, canAdd, isBlocked, toggle };
}
