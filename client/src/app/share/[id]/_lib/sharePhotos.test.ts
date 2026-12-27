// @vitest-environment node
import { getContentById } from "@/services/contentService";
import type { ContentDetail } from "@/types/content";

import { loadSharePhotos, toPhotoUrl } from "./sharePhotos";

vi.mock("@/services/contentService", () => ({ getContentById: vi.fn() }));

const JPEG = [0xff, 0xd8, 0xff, 0xe0];
const PNG = [0x89, 0x50, 0x4e, 0x47];
const BMP = [0x42, 0x4d, 0x00, 0x00];

const NO_DEADLINE = new AbortController().signal;

const photoUrl = (id: string) => `https://tong.visitkorea.or.kr/${id}.jpg`;

function image(bytes: number[]) {
  return new Response(Uint8Array.from(bytes));
}

const mockFetch = vi.fn<typeof fetch>();

beforeEach(() => {
  mockFetch.mockReset().mockImplementation(async () => image(JPEG));
  vi.stubGlobal("fetch", mockFetch);
  vi.mocked(getContentById).mockImplementation(
    async (id) =>
      ({ imageUrl: id === "none" ? null : photoUrl(id) }) as ContentDetail,
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("toPhotoUrl", () => {
  it("http 주소를 https로 바꾼다", () => {
    expect(toPhotoUrl("http://tong.visitkorea.or.kr/a.jpg")).toBe(
      "https://tong.visitkorea.or.kr/a.jpg",
    );
  });

  it.each([
    "https://example.com/a.jpg",
    "https://tong.visitkorea.or.kr.example.com/a.jpg",
    "https://tong.visitkorea.or.kr@example.com/a.jpg",
    "https://tong.visitkorea.or.kr:8443/a.jpg",
    "file://tong.visitkorea.or.kr/etc/passwd",
    "http://169.254.169.254/latest/meta-data",
    "사진 없음",
  ])("우리 사진 호스트가 아니면 받지 않는다: %s", (url) => {
    expect(toPhotoUrl(url)).toBeNull();
  });
});

describe("loadSharePhotos", () => {
  it("사진을 세 장까지만 받고 리다이렉트는 따라가지 않는다", async () => {
    const result = await loadSharePhotos(["a", "b", "c", "d"], NO_DEADLINE);

    expect(result.photos).toHaveLength(3);
    expect(result.isIncomplete).toBe(false);
    expect(mockFetch).toHaveBeenCalledTimes(3);
    expect(mockFetch.mock.calls[0][1]?.redirect).toBe("error");
  });

  it("원래 사진이 없는 일정은 실패로 보지 않는다", async () => {
    expect(await loadSharePhotos(["none"], NO_DEADLINE)).toEqual({
      photos: [],
      isIncomplete: false,
    });
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("지원하지 않는 형식이나 오류가 난 사진은 다음 장소로 메운다", async () => {
    mockFetch
      .mockResolvedValueOnce(image(BMP))
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(image(PNG));

    const result = await loadSharePhotos(
      ["a", "b", "c", "d", "e"],
      NO_DEADLINE,
    );

    expect(result.photos).toHaveLength(3);
    expect(result.isIncomplete).toBe(false);
  });

  it("길이를 알리지 않은 큰 사진은 읽다가 5MB를 넘으면 끊는다", async () => {
    const chunkSize = 1024 * 1024;
    let sent = 0;
    const cancel = vi.fn();
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        sent += 1;
        const chunk = new Uint8Array(chunkSize);
        if (sent === 1) chunk.set(JPEG);
        controller.enqueue(chunk);
        if (sent === 100) controller.close();
      },
      cancel,
    });
    mockFetch.mockResolvedValueOnce(new Response(body));

    expect(await loadSharePhotos(["a"], NO_DEADLINE)).toEqual({
      photos: [],
      isIncomplete: true,
    });
    expect(cancel).toHaveBeenCalledOnce();
    expect(sent).toBeLessThan(10);
  });

  it("장소 조회나 사진 받기가 실패하면 있는 사진만 돌려준다", async () => {
    vi.mocked(getContentById).mockRejectedValueOnce(new Error("down"));
    mockFetch.mockRejectedValueOnce(new Error("network"));

    const result = await loadSharePhotos(["a", "b", "c"], NO_DEADLINE);

    expect(result.photos).toHaveLength(1);
    expect(result.isIncomplete).toBe(true);
  });

  it("마감이 지나면 진행 중인 요청을 끊고 받은 사진만 돌려준다", async () => {
    const deadline = new AbortController();
    const hang = (signal?: AbortSignal | null) =>
      new Promise<never>((_, reject) => {
        if (signal?.aborted) reject(signal.reason);
        signal?.addEventListener("abort", () => reject(signal.reason));
      });
    mockFetch.mockImplementation(async (url, init) =>
      url === photoUrl("a") ? image(JPEG) : hang(init?.signal),
    );

    const loading = loadSharePhotos(["a", "b", "c", "d", "e"], deadline.signal);
    await vi.waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(3));
    deadline.abort();
    const result = await loading;

    expect(result.photos).toHaveLength(1);
    expect(result.isIncomplete).toBe(true);
  });

  it("장소 조회와 사진 받기에 각각 제한 시간을 건다", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout").mockImplementation(() => {
      return AbortSignal.abort();
    });

    await loadSharePhotos(["a"], NO_DEADLINE);

    expect(timeout.mock.calls).toEqual([[2000], [2000]]);
    expect(vi.mocked(getContentById).mock.calls[0][1]?.aborted).toBe(true);
    expect(mockFetch.mock.calls[0][1]?.signal?.aborted).toBe(true);
  });
});
