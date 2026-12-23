import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { RegionOption } from "@/lib/regions";

import { RegionSelect } from "./RegionSelect";

// 지역이 20곳으로 늘어난 상황. 뒤의 다섯 곳은 해외다.
const OPTIONS: RegionOption[] = Array.from({ length: 20 }, (_, i) => ({
  id: `R${i + 1}`,
  name: `지역${i + 1}`,
  area: i < 15 ? "국내" : "해외",
}));

function setup(value: string | null = null) {
  const onChange = vi.fn();
  render(<RegionSelect options={OPTIONS} value={value} onChange={onChange} />);
  fireEvent.click(screen.getByRole("button", { name: /지역 선택/ }));
  return { onChange, input: screen.getByRole("combobox") };
}

const activeName = (input: HTMLElement) =>
  document.getElementById(input.getAttribute("aria-activedescendant") ?? "")
    ?.textContent;

describe("RegionSelect", () => {
  it("닫혀 있을 때 지금 고른 지역을 보여준다", () => {
    render(<RegionSelect options={OPTIONS} value="R3" onChange={vi.fn()} />);

    expect(
      screen.getByRole("button", { name: "지역 선택, 지역3" }),
    ).toHaveTextContent("지역3");
  });

  it("모든 지역을 국내와 해외로 묶어 보여준다", () => {
    setup();

    expect(screen.getAllByRole("option")).toHaveLength(21);
    expect(
      within(screen.getByRole("group", { name: "국내" })).getAllByRole(
        "option",
      ),
    ).toHaveLength(15);
    expect(
      within(screen.getByRole("group", { name: "해외" })).getAllByRole(
        "option",
      ),
    ).toHaveLength(5);
  });

  it("이름으로 검색해 고르면 알리고 닫힌다", () => {
    const { onChange, input } = setup();

    fireEvent.change(input, { target: { value: "지역17" } });
    expect(screen.getAllByRole("option")).toHaveLength(1);
    fireEvent.click(screen.getByRole("option", { name: "지역17" }));

    expect(onChange).toHaveBeenCalledWith("R17");
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  });

  it("고른 지역에서 시작해 화살표와 Enter로 고른다", () => {
    const { onChange, input } = setup("R15");
    expect(activeName(input)).toBe("지역15");

    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(activeName(input)).toBe("지역16");
    fireEvent.keyDown(input, { key: "Enter" });

    expect(onChange).toHaveBeenCalledWith("R16");
  });

  it("한글을 조합하는 중의 Enter로는 고르지 않는다", () => {
    const { onChange, input } = setup();

    fireEvent.keyDown(input, { key: "Enter", isComposing: true });

    expect(onChange).not.toHaveBeenCalled();
  });

  it("모든 지역을 고르면 null을 알린다", () => {
    const { onChange } = setup("R3");

    fireEvent.click(screen.getByRole("option", { name: "모든 지역" }));

    expect(onChange).toHaveBeenCalledWith(null);
  });

  it("없는 지역을 찾으면 안내한다", () => {
    const { input } = setup();

    fireEvent.change(input, { target: { value: "제주" } });

    expect(screen.queryAllByRole("option")).toHaveLength(0);
    expect(screen.getByRole("status")).toHaveTextContent(
      "'제주' 지역은 아직 없어요",
    );
  });
});
