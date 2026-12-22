import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const KEY = "pick-trip-device-id";
const load = async () => (await import("./deviceId")).getDeviceId;

describe("getDeviceId", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.resetModules();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("한 번 만들어 저장하고 새로 열어도 같은 값을 쓴다", async () => {
    const id = (await load())();
    expect(localStorage.getItem(KEY)).toBe(id);
    vi.resetModules();
    expect((await load())()).toBe(id);
  });

  it("저장소를 쓸 수 없으면 이 페이지 동안 같은 값", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("denied");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("denied");
    });
    const getDeviceId = await load();
    const id = getDeviceId();
    expect(id).toBeTruthy();
    expect(getDeviceId()).toBe(id);
  });

  it("randomUUID가 없는 환경에서도 UUID를 만든다", async () => {
    const real = crypto;
    vi.stubGlobal("crypto", {
      getRandomValues: (array: Uint8Array) => real.getRandomValues(array),
    });
    expect((await load())()).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });
});
