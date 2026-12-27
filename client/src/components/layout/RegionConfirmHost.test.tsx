import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useDamiStore } from "@/stores/damiStore";

const nav = vi.hoisted(() => ({ pathname: "/chat" }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname }));

import { RegionConfirmHost } from "./RegionConfirmHost";

const answer = vi.fn((_ok: boolean) =>
  useDamiStore.setState({ regionConfirm: null }),
);
const request = (dropCount = 2) => ({
  region: "YEONGJU" as const,
  dropCount,
  keepCount: 1,
});
const ask = (dropCount?: number) =>
  act(() => useDamiStore.setState({ regionConfirm: request(dropCount) }));
const dialog = () => screen.queryByRole("alertdialog");

function setup(pathname: string) {
  nav.pathname = pathname;
  const { rerender } = render(<RegionConfirmHost />);
  return {
    go: (next: string) => {
      nav.pathname = next;
      rerender(<RegionConfirmHost />);
    },
  };
}

describe("RegionConfirmHost", () => {
  beforeEach(() => {
    answer.mockClear();
    useDamiStore.setState({
      regionConfirm: null,
      isMoving: false,
      answerRegionConfirm: answer,
    });
  });

  it.each(["/chat", "/explore", "/contents/1"])(
    "%s에서 지역 확인을 묻고 답을 전한다",
    async (pathname) => {
      setup(pathname);
      ask();
      await userEvent.click(
        screen.getByRole("button", { name: "영주만 남기기" }),
      );
      expect(answer).toHaveBeenNthCalledWith(1, true);
      expect(dialog()).toBeNull();
    },
  );

  it("떠 있는 채로 주소가 바뀌면 거절로 끝낸다", () => {
    const { go } = setup("/explore");
    ask();
    expect(dialog()).not.toBeNull();
    expect(answer).not.toHaveBeenCalled();

    go("/contents/1");
    expect(answer).toHaveBeenCalledExactlyOnceWith(false);
    expect(dialog()).toBeNull();

    // 다음 물음이 막히지 않는다.
    ask();
    expect(dialog()).not.toBeNull();
  });

  it("주소가 바뀐 직후 새로 뜬 창은 닫지 않는다", () => {
    const { go } = setup("/explore");
    go("/contents/1");
    ask();
    expect(dialog()).not.toBeNull();
    expect(answer).not.toHaveBeenCalled();
  });

  it("주소가 바뀔 때 앞 물음이 새 물음으로 바뀌어 있으면 새 물음은 둔다", () => {
    const { go } = setup("/explore");
    ask();
    act(() => {
      useDamiStore.setState({ regionConfirm: request(3) });
      go("/contents/1");
    });
    expect(answer).not.toHaveBeenCalled();
    expect(dialog()).toHaveTextContent("3곳은 바구니에서 빠져요");
  });

  it("빠질 곳이 늘어 다시 물어도 같은 화면이면 이어서 묻는다", () => {
    setup("/explore");
    ask(1);
    ask(2);
    expect(dialog()).toHaveTextContent("2곳은 바구니에서 빠져요");
    expect(answer).not.toHaveBeenCalled();
  });

  it.each(["/chat", "/chat/history"])(
    "담이의 답이 지역을 바꾸려 해도 %s면 묻는다",
    (pathname) => {
      setup(pathname);
      useDamiStore.setState({ isMoving: true });
      ask();
      expect(dialog()).not.toBeNull();
      expect(answer).not.toHaveBeenCalled();
    },
  );

  it("대화가 아닌 화면에서는 담이의 답이 물어도 창을 띄우지 않고 거절한다", () => {
    setup("/explore");
    act(() => useDamiStore.setState({ isMoving: true }));
    ask();
    expect(answer).toHaveBeenCalledExactlyOnceWith(false);
    expect(dialog()).toBeNull();
  });
});
