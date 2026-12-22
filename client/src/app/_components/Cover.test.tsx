import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import {
  COVER_REGIONS,
  type CoverArea,
  type CoverRegion,
} from "../_lib/coverRegions";
import { Cover } from "./Cover";

const makeRegion = (name: string, area: CoverArea): CoverRegion => ({
  id: name,
  name,
  area,
  highlights: [`${name} 명소`],
  imageUrl: "https://tong.visitkorea.or.kr/x.jpg",
  imageAlt: `${name} 사진`,
  href: `/explore?region=${name}`,
});

const NINE_REGIONS = [
  ...["하동", "영주", "예천", "남해", "합천", "의성"].map((name) =>
    makeRegion(name, "국내"),
  ),
  ...["교토", "타이난", "호이안"].map((name) => makeRegion(name, "해외")),
];

const rowNames = () =>
  screen
    .getAllByRole("link", { name: /둘러보기:/ })
    .map((link) => link.getAttribute("aria-label")?.split(" ")[0]);

const pressedNames = () =>
  screen
    .queryAllByRole("button", { pressed: true })
    .map((button) => button.textContent);

describe("Cover", () => {
  it("지역이 세 곳이면 세 행만 보이고 지역 고르기 버튼은 없다", () => {
    render(<Cover regions={COVER_REGIONS} />);

    expect(rowNames()).toEqual(["하동", "영주", "예천"]);
    expect(
      screen.getByRole("link", { name: /^하동 둘러보기/ }),
    ).toHaveAttribute("href", "/explore?region=HADONG");
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("일정 짜기와 직접 둘러보기 링크를 보여 준다", () => {
    render(<Cover regions={COVER_REGIONS} />);

    expect(
      screen.getByRole("link", { name: "AI와 일정 짜기" }),
    ).toHaveAttribute(
      "href",
      "/select/conditions?regions=HADONG,YEONGJU,YECHEON",
    );
    expect(screen.getByRole("link", { name: "직접 둘러보기" })).toHaveAttribute(
      "href",
      "/explore",
    );
  });

  it("지역이 많으면 처음 세 행과 국내·해외 버튼을 보여 준다", () => {
    render(<Cover regions={NINE_REGIONS} />);

    expect(rowNames()).toEqual(["하동", "영주", "예천"]);
    expect(screen.getByRole("group", { name: "국내" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "해외" })).toBeInTheDocument();
    expect(screen.getAllByRole("button")).toHaveLength(9);
    expect(pressedNames()).toEqual(["하동", "영주", "예천"]);
  });

  it("지역 버튼을 누르면 그 지역이 있는 세 행으로 바뀐다", async () => {
    const user = userEvent.setup();
    render(<Cover regions={NINE_REGIONS} />);

    await user.click(screen.getByRole("button", { name: "합천" }));

    expect(rowNames()).toEqual(["남해", "합천", "의성"]);
    expect(pressedNames()).toEqual(["남해", "합천", "의성"]);

    await user.click(screen.getByRole("button", { name: "교토" }));

    expect(rowNames()).toEqual(["교토", "타이난", "호이안"]);
    expect(pressedNames()).toEqual(["교토", "타이난", "호이안"]);
    expect(screen.getByRole("button", { name: "합천" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });
});
