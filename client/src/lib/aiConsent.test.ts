import { beforeEach, describe, expect, it, vi } from "vitest";
import { blockStorage } from "@/test/promptDialog";
import {
  assertAiConsent,
  grantAiConsent,
  hasAiConsent,
  revokeAiConsent,
  subscribeAiConsent,
} from "./aiConsent";
import { ApiError } from "./errors";

const KEY = "ai.consent";

describe("aiConsent", () => {
  beforeEach(() => {
    revokeAiConsent();
    localStorage.clear();
  });

  it("동의하면 버전과 함께 기기에 남고, 거두면 지운다", () => {
    expect(hasAiConsent()).toBe(false);
    grantAiConsent();
    expect(localStorage.getItem(KEY)).toBe("1");
    expect(hasAiConsent()).toBe(true);
    revokeAiConsent();
    expect(localStorage.getItem(KEY)).toBeNull();
    expect(hasAiConsent()).toBe(false);
  });

  it("다른 버전의 동의는 동의로 보지 않는다", () => {
    localStorage.setItem(KEY, "0");
    expect(hasAiConsent()).toBe(false);
  });

  it("다른 탭에서 거두면 바로 따른다", () => {
    grantAiConsent();
    localStorage.removeItem(KEY);
    expect(hasAiConsent()).toBe(false);
  });

  it("저장소가 막혀도 이 페이지 동안은 기억하고 거둘 수 있다", () => {
    blockStorage();
    expect(hasAiConsent()).toBe(false);
    grantAiConsent();
    expect(hasAiConsent()).toBe(true);
    revokeAiConsent();
    expect(hasAiConsent()).toBe(false);
  });

  it.each([
    ["거두면", KEY],
    ["저장소를 비우면", null],
  ])("적지 못하고 기억만 한 탭도 다른 탭에서 %s 따른다", (_, key) => {
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    setItem.mockImplementation(() => {
      throw new DOMException("가득 참", "QuotaExceededError");
    });
    grantAiConsent();
    window.dispatchEvent(new StorageEvent("storage", { key: "다른 것" }));
    expect(hasAiConsent()).toBe(true);
    // 내 정보 화면을 열지 않아 듣는 곳이 없어도 따라야 한다.
    window.dispatchEvent(new StorageEvent("storage", { key }));
    expect(hasAiConsent()).toBe(false);
  });

  it("이 탭과 다른 탭에서 바뀐 것을 알린다", () => {
    const onChange = vi.fn();
    const stop = subscribeAiConsent(onChange);
    grantAiConsent();
    window.dispatchEvent(new StorageEvent("storage", { key: KEY }));
    window.dispatchEvent(new StorageEvent("storage", { key: "다른 것" }));
    expect(onChange).toHaveBeenCalledTimes(2);
    stop();
    revokeAiConsent();
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it("동의가 없으면 마지막 관문에서 막는다", () => {
    expect(assertAiConsent).toThrow(ApiError);
    grantAiConsent();
    expect(assertAiConsent).not.toThrow();
  });
});
