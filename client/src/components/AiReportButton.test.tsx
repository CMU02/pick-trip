import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/errors";
import { sendAiReport } from "@/services/reportService";
import { useNoticeStore } from "@/stores/noticeStore";
import { passDoubleTap } from "@/test/promptDialog";

import { AiReportButton } from "./AiReportButton";

vi.mock("@/services/reportService", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/services/reportService")>()),
  sendAiReport: vi.fn(),
}));

const send = vi.mocked(sendAiReport);
const onReported = vi.fn();

function Reply({ question = "물음" }: { question?: string | null }) {
  const [isReported, setIsReported] = useState(false);
  return (
    <AiReportButton
      target="DAMI_REPLY"
      content="답"
      question={question}
      isReported={isReported}
      onReported={() => {
        onReported();
        setIsReported(true);
      }}
    />
  );
}

const flag = () => screen.getByRole("button", { name: "이 답 신고하기" });
const openFlag = () => userEvent.click(flag());
const submit = () => screen.getByRole("button", { name: "신고하기" });
const reason = (name = "사실과 달라요") => screen.getByRole("radio", { name });
const detail = () => screen.getByRole("textbox", { name: /자세한 내용/ });
const notice = () => useNoticeStore.getState().notice?.text;

async function fill() {
  await openFlag();
  await passDoubleTap();
  await userEvent.click(reason());
  await userEvent.type(detail(), "주소가 달라요");
}

describe("AiReportButton", () => {
  beforeEach(() => {
    send.mockReset();
    onReported.mockReset();
    useNoticeStore.setState({ notice: null });
  });

  it("사유를 고르기 전에는 신고할 수 없다", async () => {
    render(<Reply />);
    await openFlag();
    await passDoubleTap();
    expect(
      screen.getByRole("dialog", { name: "이 답에 어떤 문제가 있나요?" }),
    ).toHaveAccessibleDescription(
      "담이의 이 답과 바로 앞 질문이 PickTrip 운영팀에 전달돼요. 1년 뒤 지워요.",
    );
    expect(submit()).toBeDisabled();
    await userEvent.click(reason());
    expect(submit()).toBeEnabled();
  });

  it("앞 질문이 없으면 안내에서 빼고 null로 보낸다", async () => {
    send.mockResolvedValue();
    render(<Reply question={null} />);
    await openFlag();
    await passDoubleTap();
    expect(screen.getByRole("dialog")).toHaveAccessibleDescription(
      "담이의 이 답이 PickTrip 운영팀에 전달돼요. 1년 뒤 지워요.",
    );
    await userEvent.click(reason());
    await userEvent.click(submit());
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({ question: null, detail: "" }),
    );
  });

  it("보내는 중에는 닫히지 않고 연달아 눌러도 한 번만 보낸 뒤, 마치면 깃발로 돌아온다", async () => {
    let finish = () => {};
    send.mockReturnValue(
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
    );
    render(<Reply />);
    await fill();
    await userEvent.dblClick(submit());
    await userEvent.keyboard("{Escape}");
    await userEvent.click(screen.getByRole("button", { name: "취소" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(send).toHaveBeenCalledExactlyOnceWith({
      target: "DAMI_REPLY",
      reason: "INACCURATE",
      content: "답",
      question: "물음",
      detail: "주소가 달라요",
    });

    await act(async () => finish());

    expect(onReported).toHaveBeenCalledTimes(1);
    const done = await screen.findByRole("button", { name: "신고한 답" });
    await waitFor(() => expect(done).toHaveFocus());
    expect(notice()).toBe("신고했어요. 확인하고 고칠게요.");

    await userEvent.click(done);
    expect(notice()).toBe("이미 신고한 답이에요.");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(send).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["서버 오류", new ApiError(500, "x"), "보내지 못했어요. 다시 눌러 주세요"],
    [
      "시간 초과",
      new ApiError(0, "x", "CLIENT_TIMEOUT"),
      "보내지 못했어요. 다시 눌러 주세요",
    ],
    [
      "한도 초과",
      new ApiError(429, "x", "AI_REPORT_RATE_LIMITED"),
      "오늘은 더 신고할 수 없어요. 내일 다시 시도해 주세요",
    ],
  ])(
    "%s면 적은 것을 두고 알리고, 다시 보낼 수 있다",
    async (_, error, text) => {
      send.mockRejectedValueOnce(error).mockResolvedValueOnce();
      render(<Reply />);
      await fill();
      await userEvent.click(submit());

      expect(await screen.findByRole("alert")).toHaveTextContent(text);
      expect(reason()).toBeChecked();
      expect(detail()).toHaveValue("주소가 달라요");
      expect(onReported).not.toHaveBeenCalled();

      await userEvent.click(submit());
      expect(send).toHaveBeenCalledTimes(2);
      await waitFor(() => expect(onReported).toHaveBeenCalledTimes(1));
    },
  );

  it("닫았다 다시 열어도 적던 것이 남고, 닫으면 깃발로 돌아온다", async () => {
    render(<Reply />);
    await fill();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(flag()).toHaveFocus());
    await openFlag();
    expect(reason()).toBeChecked();
    expect(detail()).toHaveValue("주소가 달라요");
  });
});
