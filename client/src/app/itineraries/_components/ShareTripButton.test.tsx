import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/errors";
import { dismissNotice, useNoticeStore } from "@/stores/noticeStore";
import { ShareTripButton } from "./ShareTripButton";

const mockShareItinerary = vi.fn<(id: string) => Promise<string>>();
const ABANDONED = new Error("그만둔 요청");
vi.mock("@/hooks/useItineraries", () => ({
  useShareItinerary: () => mockShareItinerary,
  isAbandoned: (err: unknown) => err === ABANDONED,
}));

const writeText = vi.fn();
const share = vi.fn();

const URL = `${window.location.origin}/share/share-token-1`;

const notice = () => useNoticeStore.getState().notice?.text;
const shareButton = () =>
  screen.getByRole("button", { name: "하동 여행 공유하기" });

function open() {
  return render(
    <ShareTripButton
      itineraryId="itinerary-1"
      title="하동 여행"
      variant="icon"
    />,
  );
}

const setTouch = (isTouch: boolean) =>
  vi
    .spyOn(window, "matchMedia")
    .mockImplementation(
      (query) =>
        ({ matches: isTouch && query === "(pointer: coarse)" }) as never,
    );

describe("ShareTripButton", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    dismissNotice();
    writeText.mockResolvedValue(undefined);
    share.mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText }, share });
    setTouch(false);
    mockShareItinerary.mockResolvedValue(URL);
  });

  it("링크를 만들어 복사하고 알린다", async () => {
    open();
    await userEvent.click(shareButton());

    await waitFor(() => expect(notice()).toBe("공유 링크를 복사했어요"));
    expect(mockShareItinerary).toHaveBeenCalledWith("itinerary-1");
    expect(writeText).toHaveBeenCalledWith(URL);
    expect(share).not.toHaveBeenCalled();
  });

  it("손으로 누르는 화면에서는 공유 창을 연다", async () => {
    setTouch(true);
    open();
    await userEvent.click(shareButton());

    await waitFor(() =>
      expect(share).toHaveBeenCalledWith({ title: "하동 여행", url: URL }),
    );
    expect(writeText).not.toHaveBeenCalled();
    expect(notice()).toBeUndefined();
  });

  it("공유 창을 닫으면 조용히 끝낸다", async () => {
    setTouch(true);
    share.mockRejectedValue(new DOMException("닫음", "AbortError"));
    open();
    await userEvent.click(shareButton());

    await waitFor(() => expect(share).toHaveBeenCalled());
    await waitFor(() =>
      expect(shareButton()).toHaveAttribute("aria-disabled", "false"),
    );
    expect(writeText).not.toHaveBeenCalled();
    expect(notice()).toBeUndefined();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("공유 창이 막히면 복사한다", async () => {
    setTouch(true);
    share.mockRejectedValue(new DOMException("막힘", "NotAllowedError"));
    open();
    await userEvent.click(shareButton());

    await waitFor(() => expect(notice()).toBe("공유 링크를 복사했어요"));
  });

  it("복사도 막히면 대화상자에 링크를 보이고, 닫으면 버튼으로 초점을 돌린다", async () => {
    writeText.mockRejectedValueOnce(new Error("막힘"));
    open();
    await userEvent.click(shareButton());

    expect(await screen.findByRole("alertdialog")).toBeInTheDocument();
    expect(screen.getByLabelText("공유 링크")).toHaveValue(URL);
    expect(notice()).toBeUndefined();

    await userEvent.click(screen.getByRole("button", { name: "복사" }));
    expect(writeText).toHaveBeenLastCalledWith(URL);
    expect(
      await screen.findByRole("button", { name: "복사됨" }),
    ).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "닫기" }));
    await waitFor(() => expect(shareButton()).toHaveFocus());
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("만들지 못하면 서버의 말을 알리고 다시 누를 수 있다", async () => {
    mockShareItinerary.mockRejectedValueOnce(
      new ApiError(500, "공유 링크 생성에 실패했습니다.", "INTERNAL_ERROR"),
    );
    open();
    await userEvent.click(shareButton());
    await waitFor(() =>
      expect(notice()).toBe("공유 링크 생성에 실패했습니다."),
    );

    await userEvent.click(shareButton());
    await waitFor(() => expect(notice()).toBe("공유 링크를 복사했어요"));
  });

  it("만드는 동안 두 번 만들지 않고 초점을 지킨다", async () => {
    let finish = () => {};
    mockShareItinerary.mockReturnValue(
      new Promise((resolve) => {
        finish = () => resolve(URL);
      }),
    );
    open();
    await userEvent.click(shareButton());
    await userEvent.click(shareButton());

    expect(mockShareItinerary).toHaveBeenCalledTimes(1);
    expect(shareButton()).toHaveAttribute("aria-disabled", "true");
    expect(shareButton()).toHaveFocus();

    finish();
    await waitFor(() => expect(notice()).toBe("공유 링크를 복사했어요"));
  });

  it("만드는 사이 화면을 떠나거나 회원이 바뀌면 복사하지도 알리지도 않는다", async () => {
    let finish = () => {};
    mockShareItinerary.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = () => resolve(URL);
      }),
    );
    const { unmount } = open();
    await userEvent.click(shareButton());
    unmount();
    finish();

    mockShareItinerary.mockRejectedValueOnce(ABANDONED);
    open();
    await userEvent.click(shareButton());
    await waitFor(() =>
      expect(shareButton()).toHaveAttribute("aria-disabled", "false"),
    );

    expect(writeText).not.toHaveBeenCalled();
    expect(notice()).toBeUndefined();
  });

  it("공유 창이 떠 있는 사이 화면을 떠났으면 막혀도 복사하지 않는다", async () => {
    setTouch(true);
    let block = () => {};
    share.mockReturnValue(
      new Promise((_, reject) => {
        block = () => reject(new DOMException("막힘", "NotAllowedError"));
      }),
    );
    const { unmount } = open();
    await userEvent.click(shareButton());
    await waitFor(() => expect(share).toHaveBeenCalled());
    unmount();
    await act(async () => block());

    expect(writeText).not.toHaveBeenCalled();
    expect(notice()).toBeUndefined();
  });

  it("아래 줄에서는 '공유' 버튼이고, 끄면 누를 수 없다", () => {
    render(
      <ShareTripButton
        itineraryId="itinerary-1"
        title="하동 여행"
        variant="bar"
        isDisabled
      />,
    );

    expect(screen.getByRole("button", { name: "공유" })).toBeDisabled();
  });
});
