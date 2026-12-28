import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useBasketStore } from "@/stores/basketStore";
import { useDamiStore } from "@/stores/damiStore";
import {
  dismissNotice,
  SESSION_CHECKING,
  useNoticeStore,
} from "@/stores/noticeStore";
import { BASKET_BUSY, BASKET_WAITING } from "@/types/basket";
import type { Content } from "@/types/content";
import type { Region } from "@/types/region";

import { useBasketToggle } from "./useBasketToggle";

const content = (id: string, region: Region = "HADONG"): Content => ({
  id,
  name: `장소${id}`,
  region,
  imageUrl: null,
  address: "",
});

const BASKET_KEY = "pick-trip-basket";
const notice = () => useNoticeStore.getState().notice?.text;
const ids = () => useBasketStore.getState().items.map((i) => i.content.id);
const { toggleBasket } = useDamiStore.getState();

function setup(target: Content) {
  const { result } = renderHook(() => useBasketToggle(target));
  return { result, press: () => act(() => result.current.toggle()) };
}

const answer = (ok: boolean) =>
  act(async () => useDamiStore.getState().answerRegionConfirm(ok));

beforeEach(() => {
  localStorage.clear();
  useBasketStore.setState({ items: [], hydrated: true });
  useDamiStore.getState().reset();
  useDamiStore.setState({
    hydrated: true,
    pending: false,
    awaitingReply: false,
    toggleBasket,
  });
  dismissNotice();
});

describe("useBasketToggle", () => {
  it("담고 빼면서 결과를 알린다", async () => {
    const { result, press } = setup(content("a"));
    expect(result.current).toMatchObject({ inBasket: false, canAdd: true });

    await press();
    expect(result.current.inBasket).toBe(true);
    expect(notice()).toBe("장소a를 바구니에 담았어요");

    await press();
    expect(ids()).toEqual([]);
    expect(notice()).toBe("장소a를 바구니에서 뺐어요");
  });

  it("같은 지역은 묻지 않고, 다른 지역은 물어서 거절하면 그대로 둔다", async () => {
    await setup(content("a")).press();
    await setup(content("b")).press();
    expect(ids()).toEqual(["a", "b"]);
    dismissNotice();

    const { result } = setup(content("y", "YEONGJU"));
    let toggling = Promise.resolve();
    act(() => {
      toggling = result.current.toggle();
    });
    expect(useDamiStore.getState().regionConfirm).toEqual({
      region: "YEONGJU",
      dropCount: 2,
      keepCount: 0,
    });
    // 스스로 담는 동안에는 막힌 것으로 보지 않는다.
    expect(result.current.isBlocked).toBe(false);
    await answer(false);
    await act(() => toggling);

    expect(ids()).toEqual(["a", "b"]);
    expect(useDamiStore.getState().basketTrip.region).toBe("HADONG");
    expect(notice()).toBeUndefined();
  });

  it("받아들이면 새로 담은 한 곳만 남는다", async () => {
    await setup(content("a")).press();
    const { result } = setup(content("y", "YEONGJU"));
    let toggling = Promise.resolve();
    act(() => {
      toggling = result.current.toggle();
    });
    await answer(true);
    await act(() => toggling);

    expect(ids()).toEqual(["y"]);
    expect(useDamiStore.getState().basketTrip.region).toBe("YEONGJU");
  });

  it.each([
    [true, BASKET_WAITING],
    [false, BASKET_BUSY],
  ])(
    "다른 일을 하는 중이면 담지 않고 까닭을 알리지만 빼기는 된다(답 기다림: %s)",
    async (awaitingReply, reason) => {
      await setup(content("a")).press();
      act(() => useDamiStore.setState({ pending: true, awaitingReply }));

      const adding = setup(content("b"));
      expect(adding.result.current.isBlocked).toBe(true);
      await adding.press();
      expect(notice()).toBe(reason);
      expect(ids()).toEqual(["a"]);

      const removing = setup(content("a"));
      expect(removing.result.current.isBlocked).toBe(false);
      await removing.press();
      expect(ids()).toEqual([]);
    },
  );

  it("누구의 여행인지 모르거나 바구니를 읽기 전이면 담지 않는다", async () => {
    useDamiStore.setState({ hydrated: false });
    const { press } = setup(content("a"));
    await press();
    expect(notice()).toBe(SESSION_CHECKING);
    dismissNotice();

    // 마운트하면서 읽으므로 그 전에 누른 것을 흉내 낸다.
    act(() => {
      useDamiStore.setState({ hydrated: true });
      useBasketStore.setState({ hydrated: false });
    });
    await press();
    expect(notice()).toBe(BASKET_BUSY);
    expect(ids()).toEqual([]);
    expect(localStorage).toHaveLength(0);
  });

  it("다른 탭에서 이미 담았거나 뺀 곳은 누른 것과 반대로 바꾸지 않는다", async () => {
    await setup(content("a")).press();
    const { result, press } = setup(content("a"));
    const stored = localStorage.getItem(BASKET_KEY) ?? "";
    dismissNotice();

    localStorage.setItem(BASKET_KEY, "[]");
    expect(result.current.inBasket).toBe(true);
    await press();
    expect(result.current.inBasket).toBe(false);
    expect(ids()).toEqual([]);

    localStorage.setItem(BASKET_KEY, stored);
    await press();
    expect(result.current.inBasket).toBe(true);
    expect(ids()).toEqual(["a"]);
    expect(notice()).toBeUndefined();
  });

  it("지원하지 않는 지역은 담지 못한다", async () => {
    const { result, press } = setup(content("a", "BUSAN" as Region));
    expect(result.current.canAdd).toBe(false);
    await press();
    expect(ids()).toEqual([]);
  });

  it("담는 중에 또 눌러도 한 번만 담는다", async () => {
    let finish = (_message: string) => {};
    const slow = vi.fn(
      () =>
        new Promise<string>((resolve) => {
          finish = resolve;
        }),
    );
    useDamiStore.setState({ toggleBasket: slow });
    const { result } = setup(content("a"));
    act(() => void result.current.toggle());
    act(() => void result.current.toggle());
    await act(async () => finish("담았어요"));
    expect(slow).toHaveBeenCalledTimes(1);
  });

  describe("되돌리기", () => {
    const action = () => useNoticeStore.getState().notice?.action;
    const undo = () =>
      act(() => {
        const undoing = action();
        expect(undoing?.label).toBe("되돌리기");
        dismissNotice();
        undoing?.onAction();
      });
    const store = (...targets: Content[]) =>
      act(() =>
        useBasketStore.getState().save(
          targets.map((target) => ({
            content: target,
            addedAt: 1,
            priority: "MUST",
            desiredStayMinutes: 90,
          })),
        ),
      );
    const storedIds = () =>
      JSON.parse(localStorage.getItem(BASKET_KEY) ?? "[]").map(
        (item: { content: Content }) => item.content.id,
      );

    it("담은 것을 되돌리면 그것만 빠진다", async () => {
      store(content("a"));
      await setup(content("b")).press();
      undo();

      expect(ids()).toEqual(["a"]);
      expect(notice()).toBe("되돌렸어요");
    });

    it("뺀 것을 되돌리면 정해 둔 값과 함께 원래 자리로 돌아온다", async () => {
      store(content("a"), content("b"), content("c"));
      const before = useBasketStore.getState().items;
      await setup(content("b")).press();
      expect(ids()).toEqual(["a", "c"]);
      undo();

      expect(useBasketStore.getState().items).toEqual(before);
      expect(notice()).toBe("되돌렸어요");
    });

    it("그사이 다른 탭에서 바꾼 것은 덮지 않는다", async () => {
      store(content("a"), content("b"));
      const full = localStorage.getItem(BASKET_KEY) ?? "";
      await setup(content("b")).press();
      // 다른 탭이 b를 다시 담았다.
      localStorage.setItem(BASKET_KEY, full);
      undo();
      expect(ids()).toEqual(["a", "b"]);
      expect(notice()).toBe("그사이 바구니가 바뀌어 되돌리지 않았어요");

      await setup(content("c")).press();
      // 다른 탭이 c를 이미 뺐다.
      localStorage.setItem(BASKET_KEY, full);
      undo();
      expect(storedIds()).toEqual(["a", "b"]);
      expect(notice()).toBe("그사이 바구니가 바뀌어 되돌리지 않았어요");
    });

    it("지역을 바꾸면서 다른 곳이 빠졌으면 되돌리기를 붙이지 않는다", async () => {
      await setup(content("a")).press();
      const { result } = setup(content("y", "YEONGJU"));
      let toggling = Promise.resolve();
      act(() => {
        toggling = result.current.toggle();
      });
      await answer(true);
      await act(() => toggling);

      expect(notice()).toBe("장소y를 바구니에 담았어요");
      expect(action()).toBeUndefined();
    });

    it("그사이 회원이 바뀌었으면 아무것도 하지 않는다", async () => {
      store(content("a"));
      await setup(content("a")).press();
      act(() => useDamiStore.setState({ owner: "uid-other" }));
      undo();

      expect(ids()).toEqual([]);
      expect(notice()).toBeUndefined();
    });

    it("바구니가 빈 뒤 여행 지역이 바뀌었으면 앞 지역의 장소를 되살리지 않는다", async () => {
      await setup(content("a")).press();
      await setup(content("a")).press();
      const undoing = action();
      await act(async () => {
        await useDamiStore.getState().prepareRegion("YEONGJU");
      });
      act(() => undoing?.onAction());

      expect(ids()).toEqual([]);
      expect(notice()).toBe("그사이 바구니가 바뀌어 되돌리지 않았어요");
    });

    it("저장하지 못하면 그대로 두고 알린다", async () => {
      store(content("a"));
      await setup(content("a")).press();
      vi.spyOn(console, "warn").mockImplementation(() => {});
      const undoing = action();
      vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
        throw new DOMException("가득 참", "QuotaExceededError");
      });
      act(() => undoing?.onAction());

      expect(ids()).toEqual([]);
      expect(notice()).toBe("바구니를 바꾸지 못했어요. 다시 시도해 주세요.");
      expect(action()).toBeUndefined();
    });

    it("바꾸지 못했다는 알림에는 되돌리기가 없다", async () => {
      useDamiStore.setState({ toggleBasket: async () => "바꾸지 못했어요" });
      await setup(content("a")).press();

      expect(notice()).toBe("바꾸지 못했어요");
      expect(action()).toBeUndefined();
    });
  });
});
