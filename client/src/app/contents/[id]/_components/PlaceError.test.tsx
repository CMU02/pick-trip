import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const router = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

import { useMapStageStore } from "@/stores/mapStageStore";
import { usePlaceTrailStore } from "@/stores/placeTrailStore";

import { PlaceError } from "./PlaceError";

describe("PlaceError", () => {
  beforeEach(() => {
    usePlaceTrailStore.setState(usePlaceTrailStore.getInitialState(), true);
    useMapStageStore.setState(useMapStageStore.getInitialState(), true);
  });

  it("지도 자리를 없애고 알린다", () => {
    render(<PlaceError />);

    expect(screen.getByRole("alert")).toHaveTextContent(
      "장소 정보를 불러오지 못했어요",
    );
    expect(useMapStageStore.getState().blankOwner).toBe("place");
  });

  it("다시 시도하면 서버에 다시 묻고, 바뀐 화면의 제목이 초점을 받는다", async () => {
    const { rerender } = render(<PlaceError key="error" />);

    await userEvent.click(screen.getByRole("button", { name: "다시 시도" }));
    expect(router.refresh).toHaveBeenCalledOnce();

    rerender(<h1 tabIndex={-1}>쌍계사</h1>);
    expect(screen.getByRole("heading", { name: "쌍계사" })).toHaveFocus();
  });

  it("돌아가기를 둔다", async () => {
    render(<PlaceError />);

    await userEvent.click(screen.getByRole("button", { name: "탐색으로" }));
    expect(router.push).toHaveBeenCalledWith("/explore");
  });
});
