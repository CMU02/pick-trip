import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  hasPendingGenerate,
  PENDING_GENERATE_OPTIONS_KEY,
  savePendingGenerateOptions,
  takePendingGenerate,
} from "./pendingGenerate";

const blockStorage = () => {
  for (const method of ["getItem", "setItem", "removeItem"] as const) {
    vi.spyOn(Storage.prototype, method).mockImplementation(() => {
      throw new Error("막힘");
    });
  }
};

beforeEach(() => {
  vi.restoreAllMocks();
  takePendingGenerate();
  sessionStorage.clear();
});

describe("pendingGenerate", () => {
  it("일정 화면이 읽을 자리에 남긴다", () => {
    savePendingGenerateOptions({ travelModes: ["CAR"] });
    expect(sessionStorage.getItem(PENDING_GENERATE_OPTIONS_KEY)).toBe(
      '{"travelModes":["CAR"]}',
    );
  });

  it("한 번만 꺼낼 수 있다", () => {
    expect(hasPendingGenerate()).toBe(false);
    expect(takePendingGenerate()).toBeNull();

    savePendingGenerateOptions({ travelModes: ["TRANSIT"] });
    expect(hasPendingGenerate()).toBe(true);
    expect(takePendingGenerate()).toEqual({ travelModes: ["TRANSIT"] });
    expect(hasPendingGenerate()).toBe(false);
    expect(takePendingGenerate()).toBeNull();
  });

  it("저장소가 막혀 있어도 이 탭 안에서는 넘긴다", () => {
    blockStorage();
    savePendingGenerateOptions({ startContentId: "a" });
    expect(hasPendingGenerate()).toBe(true);
    expect(takePendingGenerate()).toEqual({ startContentId: "a" });
    expect(hasPendingGenerate()).toBe(false);
    expect(takePendingGenerate()).toBeNull();
  });

  it("쓰기만 실패하면 앞서 남은 옛 옵션이 아니라 방금 것을 준다", () => {
    savePendingGenerateOptions({ startContentId: "old" });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("가득 참");
    });
    savePendingGenerateOptions({ startContentId: "new" });
    expect(takePendingGenerate()).toEqual({ startContentId: "new" });
    expect(takePendingGenerate()).toBeNull();
  });

  it.each(["{", "null", "[]", '"CAR"', '{"travelModes":"CAR"}'])(
    "깨진 값 %s은 자동차로 만들고 지운다",
    (stored) => {
      sessionStorage.setItem(PENDING_GENERATE_OPTIONS_KEY, stored);
      expect(takePendingGenerate()).toEqual({ travelModes: ["CAR"] });
      expect(hasPendingGenerate()).toBe(false);
    },
  );
});
