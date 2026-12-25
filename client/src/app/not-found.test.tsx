import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import NotFound, { metadata } from "./not-found";

describe("404 화면", () => {
  it("제목 하나로 무엇이 잘못됐는지 알린다", () => {
    render(<NotFound />);

    const headings = screen.getAllByRole("heading", { level: 1 });
    expect(headings).toHaveLength(1);
    expect(headings[0]).toHaveTextContent("찾는 페이지가 없어요");
  });

  it("탐색을 먼저, 홈을 다음에 권한다", () => {
    render(<NotFound />);

    expect(
      screen
        .getAllByRole("link")
        .map((link) => [link.textContent, link.getAttribute("href")]),
    ).toEqual([
      ["둘러보기", "/explore"],
      ["홈으로", "/"],
    ]);
  });

  // 브랜드는 루트 layout의 title.template이, noindex는 Next가 404 응답에 붙인다.
  it("제목은 한국어이고 robots는 따로 적지 않는다", () => {
    expect(metadata).toEqual({ title: "페이지를 찾을 수 없어요" });
  });
});
