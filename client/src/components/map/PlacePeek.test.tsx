import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useBasketStore } from "@/stores/basketStore";
import { useDamiStore } from "@/stores/damiStore";
import { dismissNotice, useNoticeStore } from "@/stores/noticeStore";
import type { ScenePin } from "@/types/mapScene";
import type { Region } from "@/types/region";

import { PlacePeek } from "./PlacePeek";

const pin: ScenePin = {
  content: {
    id: "a/1",
    name: "악양면",
    region: "HADONG",
    category: "NATURE",
    imageUrl: null,
    address: "",
  },
  number: 2,
  isInBasket: false,
  lat: 35.1,
  lng: 127.7,
};

const toggleBasket = vi.fn();
const inBasket = [
  {
    content: pin.content,
    addedAt: 1,
    priority: null,
    desiredStayMinutes: null,
  },
];

describe("PlacePeek", () => {
  beforeEach(() => {
    toggleBasket.mockReset();
    localStorage.clear();
    useBasketStore.setState({ items: [], hydrated: true });
    useDamiStore.setState({
      hydrated: true,
      toggleBasket,
      pending: false,
      awaitingReply: false,
    });
    dismissNotice();
  });

  it("이름, 분류와 지역, 이유, 상세 링크를 보여 주고 포커스를 받는다", () => {
    render(
      <PlacePeek
        pin={{ ...pin, reason: "들판이 넓어요" }}
        onClose={() => {}}
      />,
    );

    expect(screen.getByRole("dialog", { name: "악양면" })).toHaveFocus();
    expect(screen.getByText("자연 · 하동")).toBeInTheDocument();
    expect(screen.getByText("들판이 넓어요")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "자세히 보기" })).toHaveAttribute(
      "href",
      "/contents/a%2F1",
    );
  });

  it("이유와 분류가 없으면 그 자리를 두지 않는다", () => {
    const { category, ...content } = pin.content;
    render(<PlacePeek pin={{ ...pin, content }} onClose={() => {}} />);
    expect(screen.getByText("하동")).toBeInTheDocument();
  });

  it("담고 뺀 결과를 알림으로 알린다", async () => {
    toggleBasket.mockResolvedValueOnce("악양면을 바구니에 담았어요");
    render(<PlacePeek pin={pin} onClose={() => {}} />);
    await userEvent.click(screen.getByRole("button", { name: "악양면 담기" }));
    expect(toggleBasket).toHaveBeenCalledWith(pin.content);
    expect(useNoticeStore.getState().notice?.text).toBe(
      "악양면을 바구니에 담았어요",
    );

    act(() => useBasketStore.setState({ items: inBasket }));
    expect(
      screen.getByRole("button", { name: "악양면 빼기" }),
    ).toBeInTheDocument();
  });

  it("답을 기다리는 중에도 빼기는 된다", async () => {
    toggleBasket.mockResolvedValueOnce("악양면을 바구니에서 뺐어요");
    useBasketStore.getState().save(inBasket);
    useDamiStore.setState({ pending: true, awaitingReply: true });
    render(<PlacePeek pin={pin} onClose={() => {}} />);
    const button = screen.getByRole("button", { name: "악양면 빼기" });
    expect(button).toHaveAttribute("aria-disabled", "false");
    await userEvent.click(button);
    expect(useNoticeStore.getState().notice?.text).toBe(
      "악양면을 바구니에서 뺐어요",
    );
  });

  it("보기만 하는 핀에는 상세 링크만 둔다", () => {
    render(<PlacePeek pin={{ ...pin, isViewOnly: true }} onClose={() => {}} />);
    expect(screen.queryByRole("button", { name: /담기|빼기/ })).toBeNull();
    expect(screen.getByRole("link", { name: "자세히 보기" })).toBeVisible();
  });

  it("보고 있는 곳에는 상세 링크를 두지 않는다", () => {
    render(<PlacePeek pin={{ ...pin, isCurrent: true }} onClose={() => {}} />);
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByRole("button", { name: "악양면 담기" })).toBeVisible();
  });

  it("지역 확인을 거절하면 알림을 띄우지 않는다", async () => {
    toggleBasket.mockResolvedValueOnce(null);
    render(<PlacePeek pin={pin} onClose={() => {}} />);
    await userEvent.click(screen.getByRole("button", { name: "악양면 담기" }));
    expect(useNoticeStore.getState().notice).toBeNull();
  });

  it("답을 기다리는 중에는 담지 않고 까닭을 알린다", async () => {
    render(<PlacePeek pin={pin} onClose={() => {}} />);
    act(() => useDamiStore.setState({ pending: true, awaitingReply: true }));
    await userEvent.click(screen.getByRole("button", { name: "악양면 담기" }));
    expect(toggleBasket).not.toHaveBeenCalled();
    expect(useNoticeStore.getState().notice?.text).toBe(
      "답을 기다리는 중이에요. 답이 오면 바구니를 바꿀 수 있어요.",
    );
  });

  it("답이 온 뒤 다른 변경을 적용하는 중에도 담지 않고 까닭을 알린다", async () => {
    render(<PlacePeek pin={pin} onClose={() => {}} />);
    act(() => useDamiStore.setState({ pending: true, awaitingReply: false }));
    const button = screen.getByRole("button", { name: "악양면 담기" });
    expect(button).toHaveAttribute("aria-disabled", "true");
    await userEvent.click(button);
    expect(toggleBasket).not.toHaveBeenCalled();
    expect(useNoticeStore.getState().notice?.text).toBe(
      "다른 변경을 적용하는 중이에요. 잠시 뒤에 다시 눌러 주세요.",
    );
  });

  it("스스로 담는 동안에는 버튼을 흐리거나 막는 알림을 띄우지 않는다", async () => {
    let finish = () => {};
    toggleBasket.mockImplementationOnce(() => {
      useDamiStore.setState({ pending: true });
      return new Promise((resolve) => {
        finish = () => {
          useDamiStore.setState({ pending: false });
          resolve("악양면을 바구니에 담았어요");
        };
      });
    });
    render(<PlacePeek pin={pin} onClose={() => {}} />);
    const button = screen.getByRole("button", { name: "악양면 담기" });
    const dimmed: (string | null)[] = [];
    const watcher = new MutationObserver(() =>
      dimmed.push(button.getAttribute("aria-disabled")),
    );
    watcher.observe(button, { attributeFilter: ["aria-disabled"] });

    await userEvent.click(button);
    await userEvent.click(button);
    expect(toggleBasket).toHaveBeenCalledTimes(1);
    expect(useNoticeStore.getState().notice).toBeNull();

    await act(async () => finish());
    expect(useNoticeStore.getState().notice?.text).toBe(
      "악양면을 바구니에 담았어요",
    );
    expect(dimmed).toEqual([]);
    watcher.disconnect();

    // 끝난 뒤에는 남의 변경에 다시 막힌다.
    act(() => useDamiStore.setState({ pending: true }));
    expect(button).toHaveAttribute("aria-disabled", "true");
  });

  it("지원하지 않는 지역이면 담기를 두지 않는다", () => {
    const content = { ...pin.content, region: "BUSAN" as Region };
    render(<PlacePeek pin={{ ...pin, content }} onClose={() => {}} />);
    expect(screen.queryByRole("button", { name: /담기/ })).toBeNull();
    expect(screen.getByRole("link", { name: "자세히 보기" })).toBeVisible();
  });

  it("닫기를 누르면 알린다", async () => {
    const onClose = vi.fn();
    render(<PlacePeek pin={pin} onClose={onClose} />);
    await userEvent.click(screen.getByRole("button", { name: "닫기" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
