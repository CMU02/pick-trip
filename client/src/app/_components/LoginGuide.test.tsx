import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { LoginGuide } from "./LoginGuide";

describe("LoginGuide", () => {
  it("둘러보고 담기는 로그인 없이 되고 AI 일정에는 로그인이 필요하다고 안내한다", () => {
    render(<LoginGuide />);

    expect(
      screen.getByRole("heading", { name: /일정을 만들 땐\s*로그인하세요/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "둘러보고 담는 것까지 돼요. 담은 곳으로 AI 일정을 만들 때는 로그인이 필요해요.",
      ),
    ).toBeInTheDocument();
  });

  it("로그인과 자주 묻는 질문으로 가는 링크가 있다", () => {
    render(<LoginGuide />);

    expect(screen.getByRole("link", { name: "로그인" })).toHaveAttribute(
      "href",
      "/login",
    );
    expect(
      screen.getByRole("link", { name: "자주 묻는 질문 더 보기" }),
    ).toHaveAttribute("href", "/faq");
  });

  it("질문 네 개와 각각의 답을 보여 준다", () => {
    render(<LoginGuide />);

    expect(screen.getAllByRole("term").map((term) => term.textContent)).toEqual(
      [
        "로그인 없이 어디까지 되나요?",
        "몇 곳을 담아야 하나요?",
        "일정은 얼마나 걸려 나오나요?",
        "나온 일정을 고칠 수 있나요?",
      ],
    );
    expect(screen.getAllByRole("definition")).toHaveLength(4);
  });
});
