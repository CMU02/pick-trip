import { useCallback, useEffect, useRef, useState } from 'react';
import { EMPTY_BASKET, loadBasket, saveBasket } from '../services/basketStorage';
import type { Basket, BasketItem } from '../types/basket';
import type { CompanionType, StylePreference } from '../types/companion';
import type { Content } from '../types/content';
import type { Priority } from '../types/priority';

export function toBasketItem(content: Content, priority: Priority): BasketItem {
  return {
    itemId: content.id,
    contentId: content.id,
    title: content.name,
    thumbnailUrl: content.imageUrl,
    priority,
    desiredStayMinutes: null,
  };
}

// 저장이 호출 순서대로 끝나게 한다. 늦게 끝난 옛 저장이 새 값을 덮어쓰지 않게 하려는 것이다.
// 실패한 저장은 그 호출자에게만 reject하고, 다음 저장은 이어서 돈다.
export function serializeSaves<T>(save: (value: T) => Promise<void>) {
  let tail: Promise<void> = Promise.resolve();
  return (value: T) => {
    const run = tail.then(() => save(value));
    tail = run.catch(() => {});
    return run;
  };
}

// 바구니는 로그인 여부와 무관하게 기기에 로컬로 저장한다.
// 로그인은 일정 저장·공유·수정 시점에만 필요하다.
export function useBasket() {
  const [basket, setBasket] = useState<Basket | undefined>(undefined);
  const [isLoading, setIsLoading] = useState(true);
  // 갱신 기준값을 state가 아니라 ref에서 읽는다. state를 읽으면 같은 렌더에서 만들어진
  // 클로저들이 모두 같은 옛 바구니를 보게 되어, 병렬로 호출됐을 때(예: 우선순위 일괄 저장)
  // 마지막 호출이 앞선 변경을 덮어쓴다.
  const latest = useRef<Basket>(EMPTY_BASKET);
  const [save] = useState(() => serializeSaves(saveBasket));

  useEffect(() => {
    // 불러오기에 실패해도 빈 바구니로 로딩을 끝내야 한다. basket이 undefined로 남으면
    // 여행 조건 복원(AppStateContext)이 끝나지 않아 이후 고른 조건이 저장되지 않는다.
    loadBasket()
      .then((loaded) => {
        latest.current = loaded;
        setBasket(loaded);
      })
      .catch((error) => {
        console.warn('[basket] 바구니 불러오기 실패', error);
        setBasket(EMPTY_BASKET);
      })
      .finally(() => setIsLoading(false));
  }, []);

  const persist = useCallback(
    async (update: (current: Basket) => Basket) => {
      const next = update(latest.current);
      latest.current = next;
      setBasket(next);
      await save(next);
    },
    [save],
  );

  const addItem = useCallback(
    async (content: Content, priority: Priority) => {
      await persist((current) => {
        if (current.items.some((item) => item.contentId === content.id)) return current;
        const item = toBasketItem(content, priority);
        return { ...current, items: [...current.items, item] };
      });
    },
    [persist],
  );

  const removeItem = useCallback(
    async (itemId: string) => {
      await persist((current) => ({
        ...current,
        items: current.items.filter((item) => item.itemId !== itemId),
      }));
    },
    [persist],
  );

  // 지역을 바꾸면 이전 지역에서 담은 콘텐츠는 새 지역과 무관해지므로 비운다.
  const clearItems = useCallback(async () => {
    await persist((current) => ({ ...current, items: [] }));
  }, [persist]);

  // 담이 되돌리기가 바구니 항목을 통째로 이전 상태로 돌린다.
  const replaceItems = useCallback(
    async (items: BasketItem[]) => {
      await persist((current) => ({ ...current, items: items.map((item) => ({ ...item })) }));
    },
    [persist],
  );

  const updateItemPriority = useCallback(
    async (itemId: string, priority: Priority) => {
      await persist((current) => ({
        ...current,
        items: current.items.map((item) => (item.itemId === itemId ? { ...item, priority } : item)),
      }));
    },
    [persist],
  );

  // 한번 지정하면 null로 되돌릴 방법이 없다(BasketItem.desiredStayMinutes 주석의 서버 제약 참고) —
  // 그래서 minutes는 항상 10~480 범위의 값만 받고, 호출부(BasketRefineContent)도 "지우기"는
  // 제공하지 않고 조정만 제공한다.
  const updateItemStayMinutes = useCallback(
    async (itemId: string, minutes: number) => {
      await persist((current) => ({
        ...current,
        items: current.items.map((item) =>
          item.itemId === itemId ? { ...item, desiredStayMinutes: minutes } : item,
        ),
      }));
    },
    [persist],
  );

  const updateConditions = useCallback(
    async (input: {
      regionId: string | null;
      travelDate: string | null;
      duration: number | null;
      companion: CompanionType | null;
      stylePrefs: StylePreference[];
    }) => {
      await persist((current) => ({
        ...current,
        conditions: {
          region: input.regionId,
          travelDate: input.travelDate,
          duration: input.duration,
          companion: input.companion,
          stylePrefs: input.stylePrefs,
        },
      }));
    },
    [persist],
  );

  return {
    basket,
    isLoading,
    addItem,
    removeItem,
    clearItems,
    replaceItems,
    updateItemPriority,
    updateItemStayMinutes,
    updateConditions,
  };
}
