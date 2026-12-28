import { beforeEach, describe, expect, it } from "vitest";

import { trailOrigin, usePlaceTrailStore } from "./placeTrailStore";

const trail = () => usePlaceTrailStore.getState();
const push = (...pathnames: string[]) => {
  for (const pathname of pathnames) trail().enter(pathname, false);
};
const pop = (pathname: string) => trail().enter(pathname, true);
const steps = () => {
  const { entries, cursor } = trail();
  return { entries, cursor };
};
const A = "/contents/a";
const B = "/contents/b";
const C = "/contents/c";

beforeEach(() => {
  usePlaceTrailStore.setState(usePlaceTrailStore.getInitialState(), true);
});

describe("상세까지 온 자취", () => {
  it("이어서 본 상세들의 바로 앞 화면이 돌아갈 곳이다", () => {
    push("/", "/dashboard", "/explore", A);
    expect(trailOrigin(trail())).toEqual({ pathname: "/explore", steps: 1 });

    push(B);
    expect(trailOrigin(trail())).toEqual({ pathname: "/explore", steps: 2 });

    push("/basket", C);
    expect(trailOrigin(trail())).toEqual({ pathname: "/basket", steps: 1 });
  });

  it("다른 화면에서 또 상세를 열고 뒤로 와도 앞 상세의 돌아갈 곳이 남는다", () => {
    push("/basket", A, "/regions/hadong", B);
    pop("/regions/hadong");
    pop(A);
    expect(trailOrigin(trail())).toEqual({ pathname: "/basket", steps: 1 });
  });

  it("앞뒤가 같은 곳이면 간 쪽의 것으로 본다", () => {
    push("/explore", A, "/basket", A);
    pop("/basket");
    trail().enter(A, true, true);
    expect(trailOrigin(trail())).toEqual({ pathname: "/basket", steps: 1 });

    pop("/basket");
    pop(A);
    expect(trailOrigin(trail())).toEqual({ pathname: "/explore", steps: 1 });
  });

  it("오래 돌아다녀도 끝없이 쌓이지 않는다", () => {
    push("/explore");
    for (let i = 0; i < 300; i += 1) push(i % 2 ? A : B);
    const { entries, cursor } = steps();
    expect(entries).toHaveLength(100);
    expect(entries[cursor]).toBe(A);
  });

  it("주소가 그대로면 아무것도 바꾸지 않는다", () => {
    push("/explore", A);
    const before = trail();
    push(A);
    pop(A);
    expect(trail()).toBe(before);
  });

  it("뒤로 가면 자르지 않고 자리만 옮기고, 거기서 새로 열면 뒤를 자른다", () => {
    push("/explore", A, B);
    pop(A);
    expect(steps()).toEqual({ entries: ["/explore", A, B], cursor: 1 });
    pop(B);
    expect(trail().cursor).toBe(2);

    pop(A);
    push(C);
    expect(steps()).toEqual({ entries: ["/explore", A, C], cursor: 2 });
  });

  it("같은 곳을 두 번 지나도 바로 앞, 바로 뒤, 가까운 차례로 찾는다", () => {
    push("/explore", A, B, A);
    pop(B);
    expect(trail().cursor).toBe(2);
    pop(A);
    expect(trail().cursor).toBe(1);
    pop(B);
    expect(trail().cursor).toBe(2);

    // 뒤로 가기를 길게 눌러 여러 곳을 건너뛴다.
    push(C, A);
    expect(trail().cursor).toBe(4);
    pop("/explore");
    expect(trail().cursor).toBe(0);
    pop(C);
    expect(trail().cursor).toBe(3);
  });

  it("처음 화면까지 돌아갔다 앞으로 가도 자취가 이어진다", () => {
    push("/explore", A, B);
    pop("/explore");
    pop(A);
    expect(steps()).toEqual({ entries: ["/explore", A, B], cursor: 1 });
    expect(trailOrigin(trail())?.pathname).toBe("/explore");
  });

  it("상세에서 다른 화면에 다녀와도 처음 화면을 잊지 않는다", () => {
    push("/explore", A, "/dashboard", "/basket");
    pop("/dashboard");
    pop(A);
    expect(trail().cursor).toBe(1);
    expect(trailOrigin(trail())?.pathname).toBe("/explore");
  });

  it("주소를 바로 열었으면 이어서 연 곳에서도 처음 화면이 없다", () => {
    push(A);
    expect(trailOrigin(trail())).toBeNull();
    push(B);
    expect(trailOrigin(trail())).toBeNull();
  });

  it("뒤로 갔는데 자취에 없는 곳이면 처음 화면을 모르는 것으로 본다", () => {
    push("/dashboard", C);
    pop("/dashboard");
    pop(A);
    expect(steps()).toEqual({ entries: [A], cursor: 0 });
    expect(trailOrigin(trail())).toBeNull();
  });
});
