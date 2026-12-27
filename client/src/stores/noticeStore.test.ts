import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { dismissNotice, showNotice, useNoticeStore } from "./noticeStore";

const notice = () => useNoticeStore.getState().notice;

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  dismissNotice();
  vi.useRealTimers();
});

describe("알림", () => {
  it("4500ms 뒤에 사라진다", () => {
    showNotice("담았어요");
    vi.advanceTimersByTime(4499);
    expect(notice()?.text).toBe("담았어요");
    vi.advanceTimersByTime(1);
    expect(notice()).toBeNull();
  });

  it("새 알림은 앞 알림을 바꾸고 시간을 처음부터 센다", () => {
    showNotice("앞");
    const first = notice();
    vi.advanceTimersByTime(3000);
    const action = { label: "되돌리기", onAction: vi.fn() };
    showNotice("뒤", action);
    expect(notice()).toMatchObject({ text: "뒤", action });
    expect(notice()?.id).not.toBe(first?.id);

    vi.advanceTimersByTime(3000);
    expect(notice()?.text).toBe("뒤");
    vi.advanceTimersByTime(1500);
    expect(notice()).toBeNull();
  });

  it("닫은 알림의 시간이 다음 알림을 지우지 않는다", () => {
    showNotice("앞");
    vi.advanceTimersByTime(4000);
    dismissNotice();
    expect(notice()).toBeNull();

    showNotice("뒤");
    vi.advanceTimersByTime(1000);
    expect(notice()?.text).toBe("뒤");
  });
});
