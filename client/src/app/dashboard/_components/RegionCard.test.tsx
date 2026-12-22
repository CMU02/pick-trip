import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { COVER_REGIONS } from "@/lib/coverRegions";
import { REGIONS } from "@/types/region";

import { REGION_PLACES } from "../_lib/regionMap";
import { RegionCard } from "./RegionCard";

const NEW_REGION = {
  ...COVER_REGIONS[0],
  id: "GYEONGJU",
  name: "경주",
  href: "/explore?region=GYEONGJU",
};

const regionLinks = () =>
  within(screen.getByRole("list"))
    .getAllByRole("link")
    .map((link) => link.getAttribute("href"));

describe("RegionCard", () => {
  it("지금 있는 지역은 모두 지도에 위치가 있다", () => {
    expect(Object.keys(REGION_PLACES).sort()).toEqual([...REGIONS].sort());
  });

  it("지도 위 라벨을 위에서 아래 순서로 그 지역 탐색 링크로 보여 준다", () => {
    const { container } = render(<RegionCard />);

    expect(regionLinks()).toEqual([
      "/explore?region=YEONGJU",
      "/explore?region=YECHEON",
      "/explore?region=HADONG",
    ]);
    expect(
      screen.getByRole("link", { name: /영주.*부석사 · 소수서원 · 무섬마을/ }),
    ).toBeInTheDocument();
    expect(container.querySelectorAll("circle")).toHaveLength(3);
  });

  it("지도 데이터 출처와 담이 지도로 가는 링크가 있다", () => {
    render(<RegionCard />);

    expect(
      screen.getByRole("link", { name: "© OpenStreetMap contributors" }),
    ).toHaveAttribute("href", "https://www.openstreetmap.org/copyright");
    expect(screen.getByRole("link", { name: "지도로 보기" })).toHaveAttribute(
      "href",
      "/chat",
    );
  });

  it("위치가 없는 지역이 하나라도 있으면 지도 대신 모든 지역을 목록으로 보여 준다", () => {
    const { container } = render(
      <RegionCard regions={[...COVER_REGIONS, NEW_REGION]} />,
    );

    expect(container.querySelector("circle")).toBeNull();
    expect(screen.queryByText(/OpenStreetMap/)).not.toBeInTheDocument();
    expect(regionLinks()).toEqual([
      "/explore?region=HADONG",
      "/explore?region=YEONGJU",
      "/explore?region=YECHEON",
      "/explore?region=GYEONGJU",
    ]);
    expect(screen.getByText("하동, 영주, 예천, 경주")).toBeInTheDocument();
  });
});
