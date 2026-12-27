import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  type Mock,
  vi,
} from "vitest";

import { ApiError } from "@/lib/errors";
import { apiClient } from "@/services/apiClient";
import type {
  BasketItem,
  BasketItemResponse,
  UpdateBasketConditionsRequest,
} from "@/types/basket";

import { syncBasket } from "./basketSync";

vi.mock("@/services/apiClient", () => ({
  apiClient: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

const METHODS = ["get", "post", "put", "patch", "delete"] as const;
type Method = (typeof METHODS)[number];

const conditions: UpdateBasketConditionsRequest = {
  region: "HADONG",
  travelDate: "2026-08-01",
  duration: 1,
  companions: [],
};

const local = (id: string, rest: Partial<BasketItem> = {}): BasketItem => ({
  content: {
    id,
    name: `장소 ${id}`,
    region: "HADONG",
    imageUrl: null,
    address: "",
  },
  addedAt: 1,
  priority: null,
  desiredStayMinutes: null,
  ...rest,
});

const remote = (
  contentId: string,
  rest: Partial<BasketItemResponse> = {},
): BasketItemResponse => ({
  itemId: `server-${contentId}`,
  contentId,
  title: `장소 ${contentId}`,
  priority: "PREFERRED",
  desiredStayMinutes: null,
  ...rest,
});

const ITEMS = "/api/v1/baskets/items";

describe("syncBasket", () => {
  let serverItems: BasketItemResponse[];
  let calls: [method: Method, url: string, body?: unknown][];

  // 바구니를 고친 요청만. 조건 저장과 조회는 늘 먼저 한 번씩 나간다.
  const changes = () => calls.slice(2);
  const on = (method: Method) => apiClient[method] as unknown as Mock;

  beforeEach(() => {
    serverItems = [];
    calls = [];
    for (const method of METHODS) {
      const hasBody = method !== "get" && method !== "delete";
      on(method)
        .mockReset()
        .mockImplementation(async (url: string, body: unknown) => {
          calls.push(hasBody ? [method, url, body] : [method, url]);
          return { data: { basketId: "b", conditions, items: serverItems } };
        });
    }
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("조건을 먼저 저장한 뒤 서버 바구니를 읽고, 없는 곳만 담은 순서대로 더한다", async () => {
    serverItems = [remote("a")];

    await syncBasket(
      conditions,
      [local("a"), local("b", { priority: "MUST" }), local("c")],
      "token",
    );

    expect(calls).toEqual([
      ["put", "/api/v1/baskets/conditions", { ...conditions, duration: 2 }],
      ["get", "/api/v1/baskets"],
      [
        "post",
        ITEMS,
        { contentId: "b", priority: "MUST_VISIT", title: "장소 b" },
      ],
      // 정하지 않은 우선순위는 "가면 좋음"이다.
      [
        "post",
        ITEMS,
        { contentId: "c", priority: "PREFERRED", title: "장소 c" },
      ],
    ]);
    expect(on("post")).toHaveBeenCalledWith(ITEMS, expect.anything(), {
      headers: { Authorization: "Bearer token" },
    });
  });

  it("바구니에 없는 서버 항목은 지운다", async () => {
    serverItems = [remote("old"), remote("a")];

    await syncBasket(conditions, [local("a")], "token");

    expect(changes()).toEqual([["delete", `${ITEMS}/server-old`]]);
  });

  it("바뀐 것이 없으면 아무것도 고치지 않는다", async () => {
    // 서버가 머무는 시간을 null로 주든 아예 빼든 같은 뜻이다.
    serverItems = [
      remote("a"),
      remote("b", { desiredStayMinutes: undefined }),
      remote("c", { priority: "MUST_VISIT", desiredStayMinutes: 90 }),
    ];

    await syncBasket(
      conditions,
      [
        local("a"),
        local("b", { priority: "SHOULD" }),
        local("c", { priority: "MUST", desiredStayMinutes: 90 }),
      ],
      "token",
    );

    expect(changes()).toEqual([]);
  });

  it.each<[string, Partial<BasketItem>, object]>([
    [
      "우선순위",
      { priority: "MUST", desiredStayMinutes: 60 },
      { priority: "MUST_VISIT" },
    ],
    [
      "머무는 시간",
      { priority: "SHOULD", desiredStayMinutes: 90 },
      { desiredStayMinutes: 90 },
    ],
    [
      "둘 다",
      { priority: "OPTIONAL", desiredStayMinutes: 90 },
      { priority: "OPTIONAL", desiredStayMinutes: 90 },
    ],
  ])(
    "서버에 있는 곳의 %s를 바꾸면 바뀐 것만 한 번에 고친다",
    async (_, change, patch) => {
      serverItems = [remote("a", { desiredStayMinutes: 60 })];

      await syncBasket(conditions, [local("a", change)], "token");

      expect(changes()).toEqual([["patch", `${ITEMS}/server-a`, patch]]);
    },
  );

  it("서버에만 머무는 시간이 남아 있으면 우선순위가 바뀌었어도 지우고 새로 담는다", async () => {
    serverItems = [remote("a", { desiredStayMinutes: 240 })];

    await syncBasket(conditions, [local("a", { priority: "MUST" })], "token");

    expect(changes()).toEqual([
      ["delete", `${ITEMS}/server-a`],
      [
        "post",
        ITEMS,
        { contentId: "a", priority: "MUST_VISIT", title: "장소 a" },
      ],
    ]);
  });

  it("이미 담긴 곳이라는 답은 넘어가고 나머지를 이어 담는다", async () => {
    on("post").mockRejectedValueOnce(
      new ApiError(409, "이미 담았어요", "BASKET_ITEM_DUPLICATE"),
    );

    await syncBasket(conditions, [local("a"), local("b")], "token");

    expect(on("post")).toHaveBeenCalledTimes(2);
  });

  it.each<[Method]>([["put"], ["get"], ["delete"], ["patch"], ["post"]])(
    "%s가 실패하면 뒤를 멈추고 던진다",
    async (method) => {
      serverItems = [remote("old"), remote("a")];
      const error = new ApiError(500, "실패");
      on(method).mockRejectedValueOnce(error);

      await expect(
        syncBasket(
          conditions,
          [local("a", { priority: "MUST" }), local("b"), local("c")],
          "token",
        ),
      ).rejects.toBe(error);

      const order: Method[] = ["put", "get", "delete", "patch", "post"];
      expect(calls.map(([called]) => called)).toEqual(
        order.slice(0, order.indexOf(method)),
      );
    },
  );

  it("앞서 맞추던 것이 끝난 뒤에 다음 것을 맞춘다", async () => {
    let answer = () => {};
    on("put").mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          answer = () => reject(new ApiError(500, "실패"));
        }),
    );

    const first = syncBasket(conditions, [local("a")], "token");
    const second = syncBasket(conditions, [local("b")], "token");
    const firstFailed = expect(first).rejects.toThrow("실패");
    await vi.waitFor(() => expect(on("put")).toHaveBeenCalledTimes(1));
    expect(calls).toEqual([]);
    answer();
    await firstFailed;
    await second;

    expect(changes()).toEqual([
      ["post", ITEMS, expect.objectContaining({ contentId: "b" })],
    ]);
  });

  it("앞서 맞추던 것이 멈춰 있으면 10초만 기다리고 맞춘다", async () => {
    vi.useFakeTimers();
    on("put").mockImplementationOnce(() => new Promise(() => {}));
    void syncBasket(conditions, [local("a")], "token");
    await vi.advanceTimersByTimeAsync(0);
    expect(on("put")).toHaveBeenCalledTimes(1);

    const second = syncBasket(conditions, [local("b")], "token");
    await vi.advanceTimersByTimeAsync(9_999);
    expect(calls).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    await second;

    expect(changes()).toEqual([
      ["post", ITEMS, expect.objectContaining({ contentId: "b" })],
    ]);
  });

  it("멈춰 있던 앞의 맞추기는 뒤늦게 풀려도 남은 것을 보내지 않는다", async () => {
    vi.useFakeTimers();
    let release = () => {};
    on("put").mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = () => resolve({ data: { conditions: { duration: 2 } } });
        }),
    );
    const first = syncBasket(conditions, [local("a")], "token");
    const failed = expect(first).rejects.toThrow();
    const second = syncBasket(conditions, [local("b")], "token");
    await vi.advanceTimersByTimeAsync(10_000);
    await second;

    release();
    await failed;

    expect(changes()).toEqual([
      ["post", ITEMS, expect.objectContaining({ contentId: "b" })],
    ]);
  });
});
