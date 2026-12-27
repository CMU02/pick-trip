// @vitest-environment node
import { readFile } from "node:fs/promises";

import { ApiError } from "@/lib/errors";
import { getContentById } from "@/services/contentService";
import { getSharedItinerary } from "@/services/shareService";
import type { ContentDetail } from "@/types/content";

import Image from "./opengraph-image";

vi.mock("@/services/shareService", () => ({ getSharedItinerary: vi.fn() }));
vi.mock("@/services/contentService", () => ({ getContentById: vi.fn() }));

const TOKEN = "secret-token";
const realFetch = globalThis.fetch;
const mockFetch = vi.fn<typeof fetch>();

function shareTitled(title: string) {
  vi.mocked(getSharedItinerary).mockResolvedValue({
    title,
    region: "HADONG",
    travelDate: "2026-10-10",
    duration: 1,
    days: [
      {
        dayId: "day-1",
        dayIndex: 1,
        items: [
          {
            itemId: "item-1",
            contentId: "c-1",
            title: "쌍계사(雙磎寺)",
            order: 0,
            reason: "",
            pinned: false,
          },
        ],
      },
    ],
  });
}

async function renderImage() {
  const response = await Image({ params: Promise.resolve({ id: TOKEN }) });
  const body = Buffer.from(await response.arrayBuffer());
  return { response, body };
}

function expectCard(body: Buffer) {
  expect(body.toString("latin1", 1, 4)).toBe("PNG");
  expect([body.readUInt32BE(16), body.readUInt32BE(20)]).toEqual([1200, 630]);
}

beforeEach(() => {
  mockFetch.mockReset();
  // 그림 엔진은 자기 wasm을 data: 주소로 fetch한다. 바깥으로 나가는 요청만 센다.
  vi.stubGlobal("fetch", ((input, init) =>
    String(input).startsWith("data:")
      ? realFetch(input, init)
      : mockFetch(input, init)) satisfies typeof fetch);
  vi.mocked(getContentById).mockResolvedValue({
    imageUrl: "http://tong.visitkorea.or.kr/a.jpg",
  } as ContentDetail);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("공유 일정 그림", () => {
  it("일정 그림을 그려 잠깐만 캐시하고 검색에는 노출하지 않는다", async () => {
    shareTitled("하동 산책");
    mockFetch.mockImplementation(
      async () => new Response(await readFile("public/wordmark.png")),
    );

    const { response, body } = await renderImage();

    expectCard(body);
    expect(mockFetch.mock.calls.map(([url]) => url)).toEqual([
      "https://tong.visitkorea.or.kr/a.jpg",
    ]);
    expect(response.headers.get("cache-control")).toBe(
      "public, max-age=600, s-maxage=600",
    );
    expect(response.headers.get("x-robots-tag")).toBe("noindex");
  });

  it("이모지·한자가 든 제목이어도 글꼴을 외부에서 받지 않는다", async () => {
    shareTitled("🌸 하동 花開 여행 ㅋㅋ “봄” 똠방각하");
    vi.mocked(getContentById).mockResolvedValue({
      imageUrl: null,
    } as ContentDetail);

    expectCard((await renderImage()).body);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("속이 깨진 사진이면 글만으로 그리고 곧 다시 시도한다", async () => {
    shareTitled("하동 산책");
    mockFetch.mockImplementation(
      async () => new Response(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0])),
    );

    const { response, body } = await renderImage();

    expectCard(body);
    expect(response.headers.get("cache-control")).toBe(
      "public, max-age=60, s-maxage=60",
    );
  });

  it("한 장만 깨졌으면 멀쩡한 사진은 남긴다", async () => {
    shareTitled("하동 산책");
    const itinerary = await getSharedItinerary(TOKEN);
    const [item] = itinerary.days[0].items;
    itinerary.days[0].items = [item, { ...item, contentId: "c-2" }];
    vi.mocked(getContentById).mockImplementation(
      async (id) =>
        ({
          imageUrl: `https://tong.visitkorea.or.kr/${id}.jpg`,
        }) as ContentDetail,
    );
    const good = await readFile("public/og-image.png");
    const broken = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0]);
    mockFetch.mockImplementation(
      async (url) => new Response(String(url).includes("c-2") ? broken : good),
    );
    const withBroken = await renderImage();

    itinerary.days[0].items = [item];
    const onlyGood = await renderImage();

    expect(withBroken.body.equals(onlyGood.body)).toBe(true);
    expect(withBroken.response.headers.get("cache-control")).toContain(
      "max-age=60,",
    );
  });

  it("만료된 링크는 서비스 기본 그림을 준다", async () => {
    vi.mocked(getSharedItinerary).mockRejectedValue(new ApiError(404, "없음"));

    const { response, body } = await renderImage();

    expect(body.equals(await readFile("public/og-image.png"))).toBe(true);
    expect(response.headers.get("cache-control")).toContain("max-age=600");
  });

  it("서버 장애면 기본 그림을 주되 캐시하지 않고, 토큰을 기록하지 않는다", async () => {
    const logs = (["log", "info", "warn", "error"] as const).map((level) =>
      vi.spyOn(console, level).mockImplementation(() => {}),
    );
    vi.mocked(getSharedItinerary).mockRejectedValue(
      new ApiError(0, `/api/v1/share/${TOKEN} 실패`),
    );

    const { response, body } = await renderImage();

    expect(body.equals(await readFile("public/og-image.png"))).toBe(true);
    expect(response.headers.get("cache-control")).toBe("no-store");
    for (const log of logs) expect(log).not.toHaveBeenCalled();
  });
});
