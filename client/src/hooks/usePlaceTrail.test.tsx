import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { usePlaceTrailStore } from "@/stores/placeTrailStore";

const push = vi.hoisted(() => vi.fn());
const router = { push };
vi.mock("next/navigation", () => ({ useRouter: () => router }));

import { usePlaceTrail, useTrackPlaceTrail } from "./usePlaceTrail";

const A = "/contents/a";
const B = "/contents/b";

function setup(first: string) {
  window.history.replaceState(null, "", first);
  const view = renderHook(
    ({ pathname }) => {
      useTrackPlaceTrail(pathname);
      return usePlaceTrail();
    },
    { initialProps: { pathname: first } },
  );
  return {
    trail: view.result,
    open(pathname: string) {
      window.history.pushState(null, "", pathname);
      view.rerender({ pathname });
    },
    // 브라우저는 주소를 먼저 바꾸고 알리며, 화면은 그 뒤에 바뀐다.
    pop(pathname: string) {
      window.history.replaceState(null, "", pathname);
      act(() => {
        window.dispatchEvent(new PopStateEvent("popstate"));
      });
      view.rerender({ pathname });
    },
  };
}

let go: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  usePlaceTrailStore.setState(usePlaceTrailStore.getInitialState(), true);
  go = vi.spyOn(window.history, "go").mockImplementation(() => {});
});

describe("usePlaceTrail", () => {
  it.each([
    ["/explore", "탐색으로"],
    ["/dashboard", "홈으로"],
    ["/basket", "바구니로"],
    ["/chat", "대화로"],
    ["/chat/history", "대화로"],
    ["/favorites", "뒤로"],
    ["/", "뒤로"],
  ])("%s에서 왔으면 %s라고 적는다", (from, label) => {
    const { trail, open } = setup(from);
    open(A);
    expect(trail.current.label).toBe(label);
  });

  it("이어서 연 상세에서 goBack은 처음 화면으로 간다", () => {
    const { trail, open } = setup("/explore");
    open(A);
    open(B);
    trail.current.goBack();
    expect(go).toHaveBeenCalledExactlyOnceWith(-2);
    expect(push).not.toHaveBeenCalled();
  });

  it("A → B → A에서 뒤로 가고 앞으로 가도 goBack이 처음 화면으로 간다", () => {
    const { trail, open, pop } = setup("/explore");
    open(A);
    open(B);
    open(A);
    const expectSteps = (steps: number) => {
      trail.current.goBack();
      expect(go).toHaveBeenLastCalledWith(-steps);
    };
    expectSteps(3);
    pop(B);
    expectSteps(2);
    pop(A);
    expectSteps(1);
    pop(B);
    expectSteps(2);
    expect(trail.current.label).toBe("탐색으로");
  });

  it("같은 상세를 두 번 열었어도 앞으로 가면 바로 앞 화면을 안다", () => {
    const entry = { index: 0 };
    vi.stubGlobal("navigation", { currentEntry: entry });
    const { trail, open, pop } = setup("/explore");
    for (const pathname of [A, "/basket", A]) {
      entry.index += 1;
      open(pathname);
    }
    entry.index = 2;
    pop("/basket");
    entry.index = 3;
    pop(A);
    expect(trail.current.label).toBe("바구니로");

    entry.index = 2;
    pop("/basket");
    entry.index = 1;
    pop(A);
    expect(trail.current.label).toBe("탐색으로");
    vi.unstubAllGlobals();
  });

  it("주소를 바로 열었으면 탐색으로 간다", () => {
    const { trail, open } = setup(A);
    expect(trail.current.label).toBe("탐색으로");
    open(B);
    trail.current.goBack();
    expect(push).toHaveBeenCalledExactlyOnceWith("/explore");
    expect(go).not.toHaveBeenCalled();
  });

  it("뒤로 가다 말고 다른 곳을 열면 새로 연 것으로 본다", () => {
    const { trail, open } = setup("/explore");
    open(A);
    window.dispatchEvent(new PopStateEvent("popstate"));
    open(B);
    trail.current.goBack();
    expect(go).toHaveBeenLastCalledWith(-2);
  });

  it("탐색에서 조건만 바꾼 것은 자취에 남지 않는다", () => {
    const { trail, open } = setup("/explore");
    window.history.replaceState(null, "", "/explore?region=HADONG");
    window.dispatchEvent(new PopStateEvent("popstate"));
    open(A);
    expect(usePlaceTrailStore.getState().entries).toEqual(["/explore", A]);
    trail.current.goBack();
    expect(go).toHaveBeenLastCalledWith(-1);
  });
});
