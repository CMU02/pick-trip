import { beforeEach, describe, expect, it, vi } from "vitest";
import { grantAiConsent, revokeAiConsent } from "@/lib/aiConsent";
import { EMPTY_TRIP } from "@/lib/dami/snapshot";
import type { BasketItem } from "@/types/basket";
import type { DamiSnapshot } from "@/types/dami";
import reply from "../test/damiReply.json";
import { apiClient } from "./apiClient";
import { sendDamiMessage } from "./damiService";

vi.mock("./apiClient", () => ({ apiClient: { post: vi.fn() } }));
vi.mock("@/lib/deviceId", () => ({ getDeviceId: () => "dev-1" }));

const post = vi.mocked(apiClient.post);
const empty: DamiSnapshot = { trip: EMPTY_TRIP, basket: [] };
const item = (id: string, over: Partial<BasketItem> = {}): BasketItem => ({
  content: {
    id,
    name: "이름",
    region: "HADONG",
    imageUrl: null,
    address: "",
  },
  addedAt: 1,
  priority: null,
  desiredStayMinutes: null,
  ...over,
});
const send = (over: Partial<Parameters<typeof sendDamiMessage>[0]> = {}) =>
  sendDamiMessage({
    message: "안녕",
    history: [],
    snapshot: empty,
    today: "2026-12-22",
    ...over,
  });
// biome-ignore lint/suspicious/noExplicitAny: 보낸 본문을 그대로 들여다본다
const sentBody = () => post.mock.calls[0][1] as any;

describe("sendDamiMessage", () => {
  beforeEach(() => {
    grantAiConsent();
    post.mockReset();
    post.mockResolvedValue({ data: reply });
  });

  it("동의가 없으면 부르는 쪽이 묻지 않았어도 보내지 않는다", async () => {
    revokeAiConsent();
    await expect(send()).rejects.toMatchObject({ code: "AI_CONSENT_REQUIRED" });
    expect(post).not.toHaveBeenCalled();
  });

  it("기기 id와 70초 대기로 보낸다", async () => {
    await send();
    expect(post).toHaveBeenCalledWith(
      "/api/v1/dami/messages",
      {
        message: "안녕",
        history: [],
        trip: {
          region: null,
          tripDate: null,
          companion: null,
          styles: [],
          travelModes: [],
          departTime: null,
          basket: [],
        },
        today: "2026-12-22",
        supportedCatalogIds: ["pick-trip:dami-travel/1"],
      },
      { timeout: 70000, headers: { "X-Device-Id": "dev-1" } },
    );
  });

  it("로그인했으면 토큰도 보낸다", async () => {
    await sendDamiMessage(
      { message: "a", history: [], snapshot: empty, today: "2026-12-22" },
      "token",
    );
    expect(post.mock.calls[0][2]?.headers).toEqual({
      Authorization: "Bearer token",
      "X-Device-Id": "dev-1",
    });
  });

  it("여행 조건을 서버 값으로 바꾼다", async () => {
    await send({
      snapshot: {
        trip: {
          region: null,
          tripDate: { startDate: "2026-12-30", nights: 1 },
          companion: "WITH_KIDS",
          companionNote: null,
          styles: ["INDOOR_NEEDED"],
          travelModes: ["CAR"],
          departTime: "09:30",
        },
        basket: [
          item("a", { priority: "MUST", desiredStayMinutes: 60 }),
          item("b"),
        ],
      },
    });
    expect(sentBody().trip).toEqual({
      region: "HADONG",
      tripDate: { startDate: "2026-12-30", nights: 1 },
      companion: "WITH_CHILD",
      styles: ["INDOOR_ALTERNATIVE"],
      travelModes: ["CAR"],
      departTime: "09:30",
      basket: [
        {
          contentId: "a",
          title: "이름",
          priority: "MUST_VISIT",
          stayMinutes: 60,
        },
        {
          contentId: "b",
          title: "이름",
          priority: "PREFERRED",
          stayMinutes: null,
        },
      ],
    });
  });

  it("다른 지역에서 담은 곳은 보내지 않는다", async () => {
    const other = item("b");
    await send({
      snapshot: {
        ...empty,
        basket: [
          item("a"),
          { ...other, content: { ...other.content, region: "YEONGJU" } },
        ],
      },
    });
    expect(
      sentBody().trip.basket.map((i: { contentId: string }) => i.contentId),
    ).toEqual(["a"]);
  });

  it("서버 상한에 맞춰 자른다", async () => {
    const place = {
      contentId: "c".repeat(50),
      title: "t".repeat(150),
      region: "r".repeat(30),
    };
    const long = item("x".repeat(50));
    long.content.name = "y".repeat(150);
    await send({
      message: "m".repeat(600),
      history: Array.from({ length: 25 }, (_, i) => ({
        user: "u".repeat(1500),
        dami: i === 24 ? null : `d${i}`,
        places: Array.from({ length: 15 }, () => place),
      })),
      snapshot: {
        trip: {
          ...EMPTY_TRIP,
          styles: [
            "LESS_WALKING",
            "FOOD_FOCUSED",
            "NATURE_FOCUSED",
            "EXPERIENCE_FOCUSED",
            "INDOOR_NEEDED",
            "LESS_WALKING",
          ],
        },
        basket: Array.from({ length: 35 }, () => long),
      },
    });
    const body = sentBody();
    expect(body.message).toHaveLength(500);
    expect(body.history).toHaveLength(20);
    expect(body.history[0].dami).toBe("d5");
    expect(body.history[19].dami).toBeNull();
    expect(body.history[0].user).toHaveLength(1000);
    expect(body.history[0].places).toHaveLength(12);
    expect(body.history[0].places[0]).toEqual({
      contentId: "c".repeat(40),
      title: "t".repeat(100),
      region: "r".repeat(20),
    });
    expect(body.trip.styles).toHaveLength(5);
    expect(body.trip.basket).toHaveLength(30);
    expect(body.trip.basket[0].contentId).toHaveLength(40);
    expect(body.trip.basket[0].title).toHaveLength(100);
  });

  it("지도 범위는 값이 있을 때만 싣는다", async () => {
    const mapView = { south: 35, west: 127, north: 35.2, east: 127.5 };
    await send({ mapView });
    expect(sentBody().mapView).toEqual(mapView);
    for (const none of [null, undefined]) {
      post.mockClear();
      await send({ mapView: none });
      expect(sentBody()).not.toHaveProperty("mapView");
    }
  });

  it("고를 말에 없는 동행은 동행이 없을 때만 20자까지 싣는다", async () => {
    const sentTrip = async (trip: Partial<DamiSnapshot["trip"]>) => {
      post.mockClear();
      await send({ snapshot: { ...empty, trip: { ...EMPTY_TRIP, ...trip } } });
      return sentBody().trip;
    };
    expect(await sentTrip({ companionNote: " 친구들과 " })).toMatchObject({
      companion: null,
      companionNote: "친구들과",
    });
    expect(
      (await sentTrip({ companionNote: "가".repeat(25) })).companionNote,
    ).toBe("가".repeat(20));
    // 잘린 자리가 이모지 가운데면 그 글자까지 뺀다.
    expect(
      (await sentTrip({ companionNote: `${"가".repeat(19)}😀` })).companionNote,
    ).toBe("가".repeat(19));
    expect(
      await sentTrip({ companion: "WITH_KIDS", companionNote: "친구들과" }),
    ).not.toHaveProperty("companionNote");
    for (const companionNote of [null, "  "]) {
      expect(await sentTrip({ companionNote })).not.toHaveProperty(
        "companionNote",
      );
    }
  });

  it("답의 조건, 동행 메모, 바꾼 이유를 읽는다", async () => {
    post.mockResolvedValue({
      data: {
        text: "안녕",
        conditions: ["STYLES", "NOPE", 3, "MAP_AREA"],
        companionNote: " 친구들과 ",
        actions: [
          { type: "SET_REGION", region: "HADONG", reason: "하동을 말해서요" },
          { type: "SET_STYLES", styles: [], reason: 3 },
        ],
      },
    });
    const result = await send();
    expect(result.conditions).toEqual(["MAP_AREA", "STYLES"]);
    expect(result.companionNote).toBe("친구들과");
    expect(result.actions.map((action) => action.reason)).toEqual([
      "하동을 말해서요",
      undefined,
    ]);
  });

  it("조건 필드가 없는 예전 서버는 null, 빈 조건은 빈 배열로 읽는다", async () => {
    post.mockResolvedValueOnce({ data: { text: "안녕" } });
    expect(await send()).toMatchObject({
      conditions: null,
      companionNote: null,
    });
    post.mockResolvedValueOnce({
      data: { text: "안녕", conditions: [], companionNote: 3 },
    });
    expect(await send()).toMatchObject({ conditions: [], companionNote: null });
  });

  it("실제 서버 답을 해석한다", async () => {
    const result = await send();
    expect(result.mood).toBe("happy");
    expect(result.places.map((p) => p.content.id)).toEqual([
      "132146",
      "130885",
      "133650",
      "128503",
    ]);
    expect(result.actions).toEqual(reply.actions);
    expect(result.suggestions).toEqual(reply.suggestions);
    expect(result.missing).toEqual(["TRIP_DATE", "PLACES"]);
    expect(result.surface?.parts).toHaveLength(2);
    expect("a2ui" in result).toBe(false);
  });

  it("깨진 항목만 버린다", async () => {
    post.mockResolvedValue({
      data: {
        text: "안녕",
        mood: "angry",
        places: [null, reply.places[0], { content: {} }],
        actions: [null, { type: "HACK" }, { type: "SET_STYLES", styles: [1] }],
        suggestions: ["좋아", 3],
        missing: ["NOPE", "REGION"],
        a2ui: [{ version: "1.0", createSurface: {} }],
      },
    });
    const result = await send();
    expect(result).toMatchObject({
      mood: "neutral",
      suggestions: ["좋아"],
      missing: ["REGION"],
      readyToPlan: false,
      surface: null,
    });
    expect(result.places).toHaveLength(1);
    expect(result.actions).toHaveLength(1);
    expect(result.actions[0]).toMatchObject({ styles: [], region: null });
  });

  it("답에 함께 적힌 조사를 앞말에 맞는 것으로 바꾼다", async () => {
    post.mockResolvedValueOnce({
      data: { text: "카페 B은(는) 1월 11일(월)에 쉬어요." },
    });
    expect((await send()).text).toBe("카페 B는 1월 11일(월)에 쉬어요.");
  });

  it("text가 문자열이 아니면 던진다", async () => {
    for (const data of [null, "<html>", { text: 1 }]) {
      post.mockResolvedValueOnce({ data });
      await expect(send()).rejects.toMatchObject({ status: 502 });
    }
  });
});
