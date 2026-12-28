import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockReplace = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mockReplace }),
}));

const mockWithdraw = vi.fn();
vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ withdraw: mockWithdraw }),
}));

import { WithdrawSection } from "./WithdrawSection";

const dialog = () => screen.queryByRole("alertdialog");

async function openDialog() {
  const user = userEvent.setup();
  render(<WithdrawSection />);
  await user.click(screen.getByRole("button", { name: "회원 탈퇴" }));
  return user;
}

describe("WithdrawSection", () => {
  beforeEach(() => {
    mockWithdraw.mockReset();
  });

  it("처음에는 '회원 탈퇴' 버튼만 보여준다", () => {
    render(<WithdrawSection />);

    expect(
      screen.getByRole("button", { name: "회원 탈퇴" }),
    ).toBeInTheDocument();
    expect(dialog()).not.toBeInTheDocument();
  });

  it("'회원 탈퇴'를 누르면 30일 복구 안내가 있는 확인 창이 열린다", async () => {
    await openDialog();

    expect(dialog()).toHaveAccessibleName("정말 탈퇴하시겠어요?");
    expect(dialog()).toHaveAccessibleDescription(
      "탈퇴해도 30일 안에 같은 소셜 계정으로 다시 로그인하면 계정이 복구됩니다. 30일이 지나면 저장한 일정·바구니·찜이 모두 삭제됩니다.",
    );
    expect(
      screen.getByRole("button", { name: "탈퇴하기" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "취소" })).toBeInTheDocument();
  });

  it("'취소'를 누르면 닫히고 초점이 누른 버튼으로 돌아간다", async () => {
    const user = await openDialog();

    await user.click(screen.getByRole("button", { name: "취소" }));

    expect(dialog()).not.toBeInTheDocument();
    expect(mockWithdraw).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "회원 탈퇴" })).toHaveFocus(),
    );
  });

  it("'탈퇴하기' 성공 시 withdraw를 호출하고 홈으로 이동한다", async () => {
    mockWithdraw.mockResolvedValueOnce(true);
    const user = await openDialog();

    await user.click(screen.getByRole("button", { name: "탈퇴하기" }));

    expect(mockWithdraw).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/"));
  });

  it("처리하는 동안에는 Esc나 취소로 닫히지 않고 두 번 보내지 않는다", async () => {
    mockWithdraw.mockReturnValue(new Promise(() => {}));
    const user = await openDialog();

    await user.click(screen.getByRole("button", { name: "탈퇴하기" }));
    const pending = screen.getByRole("button", { name: "처리 중..." });
    expect(pending).toHaveFocus();

    await user.click(pending);
    await user.click(screen.getByRole("button", { name: "취소" }));
    await user.keyboard("{Escape}");

    expect(dialog()).toBeInTheDocument();
    expect(mockWithdraw).toHaveBeenCalledTimes(1);
  });

  it("실패하면 창을 연 채 오류 문구를 보여주고, 다시 열면 지워져 있다", async () => {
    mockWithdraw.mockResolvedValueOnce(false);
    const user = await openDialog();

    await user.click(screen.getByRole("button", { name: "탈퇴하기" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "탈퇴 처리에 실패했습니다. 잠시 후 다시 시도해주세요.",
    );
    expect(dialog()).toBeInTheDocument();
    expect(mockReplace).not.toHaveBeenCalled();

    await user.keyboard("{Escape}");
    expect(dialog()).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "회원 탈퇴" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
