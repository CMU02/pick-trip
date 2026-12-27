import { beforeEach, describe, expect, it, vi } from "vitest";

import { apiClient } from "./apiClient";
import { getRecommendations } from "./recommendationService";

vi.mock("./apiClient", () => ({ apiClient: { post: vi.fn() } }));
const mockPost = vi.mocked(apiClient.post);

const raw = {
  contentId: "9",
  title: "최참판댁",
  contentTypeId: 12,
  address: "경남 하동군 악양면",
  firstImage: "",
  latitude: 35.15,
  longitude: 127.69,
  category: "CULTURE",
  summary: "소설 토지의 무대",
  indoor: false,
  region: "HADONG",
  visitorStats: null,
  defaultStayMinutes: 90,
};

describe("getRecommendations", () => {
  beforeEach(() => {
    mockPost.mockResolvedValue({
      data: { items: [{ content: raw, priority: "PREFERRED", reason: "" }] },
    });
  });

  it("박 수를 일수로, 조건을 서버 이름으로 바꾸고 토큰 없이 보낸다", async () => {
    await getRecommendations({
      region: "HADONG",
      nights: 1,
      travelDate: "2027-01-09",
      conditions: ["WITH_KIDS", "INDOOR_NEEDED"],
      category: "CULTURE",
      size: 1,
      excludeContentIds: ["1", "2"],
    });

    expect(mockPost).toHaveBeenCalledExactlyOnceWith(
      "/api/v1/recommendations",
      {
        region: "HADONG",
        duration: 2,
        travelDate: "2027-01-09",
        conditions: ["WITH_CHILD", "INDOOR_ALTERNATIVE"],
        category: "CULTURE",
        size: 1,
        excludeContentIds: ["1", "2"],
      },
    );
  });

  it("날짜가 없으면 하루로 보내고 날짜는 싣지 않는다", async () => {
    await getRecommendations({
      region: "HADONG",
      nights: 0,
      travelDate: null,
      conditions: [],
      excludeContentIds: [],
    });

    const body = mockPost.mock.lastCall?.[1];
    expect(body).toMatchObject({ duration: 1 });
    expect(JSON.parse(JSON.stringify(body))).not.toHaveProperty("travelDate");
  });

  it("서버가 받는 200개까지만 제외할 곳을 보낸다", async () => {
    await getRecommendations({
      region: "HADONG",
      nights: 0,
      travelDate: null,
      conditions: [],
      excludeContentIds: Array.from({ length: 230 }, (_, i) => `${i}`),
    });

    expect(mockPost).toHaveBeenLastCalledWith(
      "/api/v1/recommendations",
      expect.objectContaining({
        excludeContentIds: Array.from({ length: 200 }, (_, i) => `${i}`),
      }),
    );
  });

  it("추천한 장소를 화면에서 쓰는 모양으로 바꾼다", async () => {
    const [content] = await getRecommendations({
      region: "HADONG",
      nights: 0,
      travelDate: null,
      conditions: [],
      excludeContentIds: [],
    });

    expect(content).toMatchObject({
      id: "9",
      name: "최참판댁",
      region: "HADONG",
      category: "CULTURE",
      imageUrl: null,
      latitude: 35.15,
      defaultStayMinutes: 90,
    });
  });
});
