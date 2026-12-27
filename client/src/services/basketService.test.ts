import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/errors";
import type {
  AddBasketItemRequest,
  BasketItemResponse,
  BasketResponse,
  UpdateBasketConditionsRequest,
} from "@/types/basket";
import { apiClient } from "./apiClient";
import {
  addBasketItem,
  getBasket,
  removeBasketItem,
  updateBasketConditions,
  updateBasketItem,
} from "./basketService";

vi.mock("./apiClient", () => ({
  apiClient: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

const mockGet = vi.mocked(apiClient.get);
const mockPost = vi.mocked(apiClient.post);
const mockPut = vi.mocked(apiClient.put);
const mockPatch = vi.mocked(apiClient.patch);
const mockDelete = vi.mocked(apiClient.delete);

describe("updateBasketConditions", () => {
  const mockRequest: UpdateBasketConditionsRequest = {
    region: "HADONG",
    travelDate: "2025-01-15",
    duration: 1,
    companions: ["WITH_CHILD"],
  };

  // 백엔드 원본 응답: duration은 일수(박 수+1) 기준
  const rawServerResponse: BasketResponse = {
    basketId: "basket-1",
    conditions: { ...mockRequest, duration: 2 },
    items: [],
  };

  // 서비스가 반환하는 값: duration은 박 수로 변환된 상태
  const expectedResult: BasketResponse = {
    basketId: "basket-1",
    conditions: mockRequest,
    items: [],
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("PUT /api/v1/baskets/conditions를 호출하며 duration을 박 수+1(일수)로 변환하고, 응답 duration은 다시 박 수로 변환", async () => {
    mockPut.mockResolvedValueOnce({ data: rawServerResponse });

    const result = await updateBasketConditions(mockRequest);

    expect(mockPut).toHaveBeenCalledWith(
      "/api/v1/baskets/conditions",
      { ...mockRequest, duration: 2 },
      { headers: undefined },
    );
    expect(result).toEqual(expectedResult);
  });

  it("accessToken을 전달하면 Authorization 헤더를 붙인다", async () => {
    mockPut.mockResolvedValueOnce({ data: rawServerResponse });

    await updateBasketConditions(mockRequest, "access-1");

    expect(mockPut).toHaveBeenCalledWith(
      "/api/v1/baskets/conditions",
      { ...mockRequest, duration: 2 },
      { headers: { Authorization: "Bearer access-1" } },
    );
  });
});

describe("addBasketItem", () => {
  const mockRequest: AddBasketItemRequest = {
    contentId: "content-1",
    priority: "MUST_VISIT",
    title: "하동 스타트업 카페",
  };

  const mockResponse: BasketItemResponse = {
    itemId: "item-1",
    contentId: "content-1",
    title: "하동 스타트업 카페",
    priority: "MUST_VISIT",
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("POST /api/v1/baskets/items를 올바른 body로 호출하고 응답을 그대로 반환", async () => {
    mockPost.mockResolvedValueOnce({ data: mockResponse });

    const result = await addBasketItem(mockRequest);

    expect(mockPost).toHaveBeenCalledWith(
      "/api/v1/baskets/items",
      mockRequest,
      { headers: undefined },
    );
    expect(result).toEqual(mockResponse);
  });

  it("오류 전파: apiClient가 throw 하면 오류를 그대로 전파", async () => {
    const testError = new ApiError(
      409,
      "이미 바구니에 담은 콘텐츠입니다.",
      "BASKET_ITEM_DUPLICATE",
    );
    mockPost.mockRejectedValueOnce(testError);

    await expect(addBasketItem(mockRequest)).rejects.toThrow(testError);
  });

  it("accessToken을 전달하면 Authorization 헤더를 붙인다", async () => {
    mockPost.mockResolvedValueOnce({ data: mockResponse });

    await addBasketItem(mockRequest, "access-1");

    expect(mockPost).toHaveBeenCalledWith(
      "/api/v1/baskets/items",
      mockRequest,
      { headers: { Authorization: "Bearer access-1" } },
    );
  });
});

describe("getBasket", () => {
  const mockResponse: BasketResponse = {
    basketId: "basket-1",
    conditions: {
      region: "HADONG",
      travelDate: "2025-01-15",
      duration: 1,
      companions: [],
    },
    items: [
      {
        itemId: "item-1",
        contentId: "content-1",
        title: "쌍계사",
        priority: "MUST_VISIT",
      },
    ],
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("GET /api/v1/baskets를 호출하고 응답을 그대로 반환", async () => {
    mockGet.mockResolvedValueOnce({ data: mockResponse });

    const result = await getBasket();

    expect(mockGet).toHaveBeenCalledWith("/api/v1/baskets", {
      headers: undefined,
    });
    expect(result).toEqual(mockResponse);
  });

  it("accessToken을 전달하면 Authorization 헤더를 붙인다", async () => {
    mockGet.mockResolvedValueOnce({ data: mockResponse });

    await getBasket("access-1");

    expect(mockGet).toHaveBeenCalledWith("/api/v1/baskets", {
      headers: { Authorization: "Bearer access-1" },
    });
  });
});

describe("removeBasketItem", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("DELETE /api/v1/baskets/items/{itemId}를 호출한다", async () => {
    mockDelete.mockResolvedValueOnce({ data: undefined });

    await removeBasketItem("item-1");

    expect(mockDelete).toHaveBeenCalledWith("/api/v1/baskets/items/item-1", {
      headers: undefined,
    });
  });

  it("accessToken을 전달하면 Authorization 헤더를 붙인다", async () => {
    mockDelete.mockResolvedValueOnce({ data: undefined });

    await removeBasketItem("item-1", "access-1");

    expect(mockDelete).toHaveBeenCalledWith("/api/v1/baskets/items/item-1", {
      headers: { Authorization: "Bearer access-1" },
    });
  });
});

describe("updateBasketItem", () => {
  it("PATCH /api/v1/baskets/items/{itemId}에 받은 필드만 싣고 응답을 그대로 반환한다", async () => {
    const updated: BasketItemResponse = {
      itemId: "item-1",
      contentId: "content-1",
      title: "쌍계사",
      priority: "MUST_VISIT",
      desiredStayMinutes: 90,
    };
    mockPatch.mockResolvedValueOnce({ data: updated });

    const result = await updateBasketItem(
      "item-1",
      { priority: "MUST_VISIT" },
      "access-1",
    );

    expect(mockPatch).toHaveBeenCalledExactlyOnceWith(
      "/api/v1/baskets/items/item-1",
      { priority: "MUST_VISIT" },
      { headers: { Authorization: "Bearer access-1" } },
    );
    expect(result).toEqual(updated);
  });
});
