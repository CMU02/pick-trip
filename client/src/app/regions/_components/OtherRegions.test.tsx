import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { OtherRegions, type RegionLink } from "./OtherRegions";

const makeRegions = (count: number, area: RegionLink["area"]): RegionLink[] =>
  Array.from({ length: count }, (_, i) => ({
    name: `${area} ${i + 1}`,
    area,
    path: `/regions/${area}-${i + 1}`,
  }));

describe("OtherRegions", () => {
  it("지역이 많아도 모든 링크를 두고 국내와 해외로 묶는다", () => {
    render(
      <OtherRegions
        regions={[...makeRegions(4, "해외"), ...makeRegions(15, "국내")]}
      />,
    );

    expect(screen.getAllByRole("link")).toHaveLength(19);
    expect(
      screen.getAllByRole("heading", { level: 3 }).map((el) => el.textContent),
    ).toEqual(["국내", "해외"]);
    // 줄을 바꿔 390px에서도 옆으로 넘치지 않는다.
    for (const list of screen.getAllByRole("list")) {
      expect(list).toHaveClass("flex-wrap");
    }
  });

  it("묶음이 하나면 묶음 이름을 적지 않는다", () => {
    render(<OtherRegions regions={makeRegions(2, "국내")} />);

    expect(screen.queryByRole("heading", { level: 3 })).not.toBeInTheDocument();
  });

  it("다른 지역이 없으면 아무것도 그리지 않는다", () => {
    const { container } = render(<OtherRegions regions={[]} />);

    expect(container).toBeEmptyDOMElement();
  });
});
