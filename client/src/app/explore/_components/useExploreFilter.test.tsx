import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode, useInsertionEffect, useSyncExternalStore } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Next는 주소가 바뀌면(링크, 뒤로 가기, history.replaceState) useSearchParams를 다시
// 알려 준다. 여기서는 popstate로 흉내 낸다.
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => {
    const search = useSyncExternalStore(
      (onChange) => {
        window.addEventListener("popstate", onChange);
        return () => window.removeEventListener("popstate", onChange);
      },
      () => window.location.search,
      () => "",
    );
    return new URLSearchParams(search);
  },
}));

vi.mock("@/services/contentService", () => ({
  getContents: vi.fn(),
  getFestivals: vi.fn(async () => []),
}));

// 지역이 20곳으로 늘었을 때를 본다.
vi.mock("@/types/region", () => {
  const codes = Array.from({ length: 20 }, (_, i) => `R${i + 1}`);
  const map = (value: (i: number) => string) =>
    Object.fromEntries(codes.map((code, i) => [code, value(i)]));
  return {
    REGIONS: codes,
    REGION_LABELS: map((i) => `지역${i + 1}`),
    REGION_AREAS: map((i) => (i < 15 ? "국내" : "해외")),
  };
});

import { getContents } from "@/services/contentService";
import type { Content } from "@/types/content";

import { ExploreClient } from "./ExploreClient";

const mockGetContents = vi.mocked(getContents);

const place = (id: string, region: string): Content => ({
  id,
  name: `장소${id}`,
  region: region as Content["region"],
  category: "FOOD",
  imageUrl: null,
  address: "경상남도 하동군 화개면",
});

const ui = () => (
  <QueryClientProvider
    client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
  >
    <ExploreClient
      seed={{ contents: [place("1", "R1"), place("2", "R2")], total: 2 }}
      startDate="2026-12-23"
    />
  </QueryClientProvider>
);

// Next는 화면을 그린 뒤 커밋할 때 주소를 바꾼다. 첫 렌더에서는 이전 화면의 주소가 보인다.
function Arriving({ search }: { search: string }) {
  useInsertionEffect(() => {
    window.history.pushState(null, "", `/explore${search}`);
  }, [search]);
  return ui();
}

const pickRegion = (name: string) =>
  userEvent.click(
    within(screen.getByRole("group", { name: "지역" })).getByRole("button", {
      name,
    }),
  );
const heading = () => screen.getByRole("heading", { level: 1 }).textContent;

function moveTo(search: string) {
  act(() => {
    window.history.pushState(null, "", `/explore${search}`);
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
}

describe("탐색의 조건", () => {
  beforeEach(() => {
    localStorage.clear();
    window.history.replaceState(null, "", "/explore");
    mockGetContents.mockReset();
    mockGetContents.mockImplementation(async ({ regions }) => ({
      contents: regions.map((region) => place(`n-${region}`, region)),
      total: regions.length,
    }));
  });

  it.each([
    ["조건 없는 화면에서", "/", "?region=R3&cat=FOOD", "지역3에서 가 볼 곳"],
    [
      "다른 지역을 보던 화면에서",
      "/regions?region=R7",
      "?region=R3",
      "지역3에서 가 볼 곳",
    ],
    ["지역을 고른 화면에서 조건 없이", "/regions?region=R7", "", "가 볼 곳"],
  ])(
    "%s 링크로 넘어와도 새 주소의 조건을 따른다",
    async (_, from, search, title) => {
      window.history.replaceState(null, "", from);
      render(<Arriving search={search} />);

      await waitFor(() => expect(heading()).toBe(title));
      expect(decodeURIComponent(window.location.search)).toBe(search);
    },
  );

  it("지역이 20곳이어도 모두 고를 수 있고 주소에 남긴다", async () => {
    render(ui());
    // 지역이 섞여 있을 때만 카드에 지역 이름을 적는다.
    expect(screen.getByText("음식 · 지역1 화개면")).toBeInTheDocument();

    await pickRegion("지역17");

    expect(heading()).toBe("지역17에서 가 볼 곳");
    expect(window.location.search).toBe("?region=R17");
    expect(await screen.findByText("장소n-R17")).toBeInTheDocument();
    expect(screen.getByText("음식 · 화개면")).toBeInTheDocument();
    expect(screen.queryByText("장소1")).not.toBeInTheDocument();

    await pickRegion("전체");
    expect(heading()).toBe("가 볼 곳");
    expect(window.location.search).toBe("");
  });

  it("머문 채로 주소가 바뀌면 필터를 다시 맞춘다", async () => {
    render(ui());

    moveTo("?region=R2");
    expect(heading()).toBe("지역2에서 가 볼 곳");

    moveTo("?region=R3&cat=FOOD&q=n-");
    expect(heading()).toBe("지역3에서 가 볼 곳");
    expect(screen.getByRole("searchbox")).toHaveValue("n-");
    expect(screen.getByRole("button", { name: "음식" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    moveTo("");
    expect(heading()).toBe("가 볼 곳");
    expect(screen.getByRole("searchbox")).toHaveValue("");
    expect(window.location.search).toBe("");
  });

  it("머문 채로 모르는 지역이 들어와도 주소에서 지운다", () => {
    render(ui());

    moveTo("?region=NOPE&startDate=x");

    expect(heading()).toBe("가 볼 곳");
    expect(window.location.search).toBe("?startDate=x");
  });

  it("지역을 바꿔도 종류와 검색어는 남는다", async () => {
    window.history.replaceState(null, "", "/explore?region=R2&cat=FOOD&q=n-");
    render(ui());

    await pickRegion("지역3");

    expect(window.location.search).toBe("?region=R3&cat=FOOD&q=n-");
    expect(screen.getByRole("searchbox")).toHaveValue("n-");
  });

  it.each([
    ["?region=R4&cat=FOOD&q=n&ids=n-R4", "지역4에서 가 볼 곳", true],
    ["?region=NOPE", "가 볼 곳", false],
  ])(
    "StrictMode에서 두 번 실행돼도 처음 주소 %s 를 바르게 맞춘다",
    async (search, title, isKept) => {
      const container = document.createElement("div");
      document.body.append(container);
      const app = () => <StrictMode>{ui()}</StrictMode>;
      container.innerHTML = renderToString(app());
      window.history.replaceState(null, "", `/explore${search}`);

      const root = await act(async () => hydrateRoot(container, app()));

      await waitFor(() => expect(heading()).toBe(title));
      expect(window.location.search).toBe(isKept ? search : "");
      act(() => root.unmount());
      container.remove();
    },
  );

  it("스스로 바꾼 주소가 늦게 되돌아와도 입력을 되돌리지 않는다", async () => {
    const replaceState = vi.spyOn(window.history, "replaceState");
    render(ui());

    await userEvent.type(screen.getByRole("searchbox"), "장소1");
    const calls = replaceState.mock.calls.length;
    act(() => {
      window.dispatchEvent(new PopStateEvent("popstate"));
    });

    expect(screen.getByRole("searchbox")).toHaveValue("장소1");
    expect(replaceState).toHaveBeenCalledTimes(calls);
    replaceState.mockRestore();
  });

  it("서버가 만든 HTML과 어긋나지 않게 하이드레이션한 뒤 주소의 필터를 적용한다", async () => {
    const container = document.createElement("div");
    document.body.append(container);
    container.innerHTML = renderToString(ui());
    expect(container).toHaveTextContent("장소1");
    window.history.replaceState(null, "", "/explore?region=R4&startDate=x");
    const onRecoverableError = vi.fn();

    const root = await act(async () =>
      hydrateRoot(container, ui(), { onRecoverableError }),
    );

    await waitFor(() => expect(heading()).toBe("지역4에서 가 볼 곳"));
    expect(onRecoverableError).not.toHaveBeenCalled();
    expect(window.location.search).toBe("?region=R4&startDate=x");
    act(() => root.unmount());
    container.remove();
  });
});
