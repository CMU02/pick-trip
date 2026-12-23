import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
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

vi.mock("@/services/contentService", () => ({ getContents: vi.fn() }));

// 지역이 20곳으로 늘었을 때를 본다.
vi.mock("@/types/region", () => {
  const codes = Array.from({ length: 20 }, (_, i) => `R${i + 1}`);
  const map = (value: (i: number) => string) =>
    Object.fromEntries(codes.map((code, i) => [code, value(i)]));
  return {
    REGIONS: codes,
    REGION_LABELS: map((i) => `지역${i + 1}`),
    REGION_AREAS: map((i) => (i < 15 ? "국내" : "해외")),
    ALL_REGIONS_QUERY: codes.join(","),
  };
});

import { getContents } from "@/services/contentService";
import type { Content } from "@/types/content";
import { REGIONS } from "@/types/region";

import { ContentBrowser } from "./ContentBrowser";

const mockGetContents = vi.mocked(getContents);

const place = (id: string, region: string): Content => ({
  id,
  name: `장소${id}`,
  region: region as Content["region"],
  category: "FOOD",
  imageUrl: null,
  address: "",
});

const ui = (regions: readonly string[]) => (
  <QueryClientProvider
    client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
  >
    <ContentBrowser
      initialContents={[place("1", "R1"), place("2", "R2")]}
      initialTotal={2}
      queryParams={{
        regions: [...regions],
        startDate: "2026-12-23",
        nights: 0,
      }}
      title={(name) => (name ? `${name} 보기` : "모두 보기")}
      description="설명"
      renderCard={(content, hasRegion) => (
        <p key={content.id}>
          {content.name} {hasRegion ? "지역 표시" : "지역 생략"}
        </p>
      )}
      detailHref={(id) => `/contents/${id}`}
    />
  </QueryClientProvider>
);

// Next는 화면을 그린 뒤 커밋할 때 주소를 바꾼다. 첫 렌더에서는 이전 화면의 주소가 보인다.
function Arriving({ search }: { search: string }) {
  useInsertionEffect(() => {
    window.history.pushState(null, "", `/explore${search}`);
  }, [search]);
  return ui(REGIONS);
}

const heading = () => screen.getByRole("heading", { level: 1 }).textContent;

function moveTo(search: string) {
  act(() => {
    window.history.pushState(null, "", `/explore${search}`);
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
}

describe("ContentBrowser", () => {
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
    ["조건 없는 화면에서", "/", "?region=R3&cat=FOOD", "지역3 보기"],
    [
      "다른 지역을 보던 화면에서",
      "/contents?region=R7",
      "?region=R3",
      "지역3 보기",
    ],
    ["지역을 고른 화면에서 조건 없이", "/contents?region=R7", "", "모두 보기"],
  ])(
    "%s 링크로 넘어와도 새 주소의 조건을 따른다",
    async (_, from, search, title) => {
      window.history.replaceState(null, "", from);
      render(<Arriving search={search} />);

      await waitFor(() => expect(heading()).toBe(title));
      expect(decodeURIComponent(window.location.search)).toBe(search);
    },
  );

  it("지역이 20곳이어도 검색해서 고르고 주소에 남긴다", async () => {
    render(ui(REGIONS));
    expect(screen.getByText("장소1 지역 표시")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /지역 선택/ }));
    expect(screen.getAllByRole("option")).toHaveLength(21);
    await userEvent.type(screen.getByRole("combobox"), "지역17{Enter}");

    expect(heading()).toBe("지역17 보기");
    expect(window.location.search).toBe("?region=R17");
    expect(await screen.findByText("장소n-R17 지역 생략")).toBeInTheDocument();
    expect(screen.queryByText(/장소1 /)).not.toBeInTheDocument();
  });

  it("허용한 지역만 고를 수 있고, 주소의 다른 지역은 무시한다", async () => {
    window.history.replaceState(null, "", "/explore?region=R9");
    render(ui(["R1", "R2"]));

    expect(heading()).toBe("모두 보기");
    expect(window.location.search).toBe("");
    await userEvent.click(screen.getByRole("button", { name: /지역 선택/ }));
    expect(
      screen.getAllByRole("option").map((option) => option.textContent),
    ).toEqual(["모든 지역", "지역1", "지역2"]);
  });

  it("허용한 지역이 하나면 고를 것이 없어 그 지역으로 보여 준다", () => {
    render(ui(["R3"]));

    expect(heading()).toBe("지역3 보기");
    expect(
      screen.queryByRole("button", { name: /지역 선택/ }),
    ).not.toBeInTheDocument();
  });

  it("머문 채로 주소가 바뀌면 필터를 다시 맞춘다", async () => {
    render(ui(REGIONS));

    moveTo("?region=R2");
    expect(heading()).toBe("지역2 보기");

    moveTo("?region=R3&cat=FOOD&q=n-");
    expect(heading()).toBe("지역3 보기");
    expect(screen.getByRole("searchbox")).toHaveValue("n-");
    expect(screen.getByRole("button", { name: "음식" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    moveTo("");
    expect(heading()).toBe("모두 보기");
    expect(screen.getByRole("searchbox")).toHaveValue("");
    expect(window.location.search).toBe("");
  });

  it("머문 채로 허용하지 않은 지역이 들어와도 주소에서 지운다", () => {
    render(ui(["R1", "R2"]));

    moveTo("?region=R9&startDate=x");

    expect(heading()).toBe("모두 보기");
    expect(window.location.search).toBe("?startDate=x");
  });

  it("목록 앞에 제목을 두어 카드 제목이 단계를 건너뛰지 않는다", () => {
    render(ui(REGIONS));

    expect(
      screen.getByRole("heading", { level: 2, name: "장소 목록" }),
    ).toBeInTheDocument();
  });

  it.each([
    ["?region=R4&cat=FOOD&q=n&ids=n-R4", "지역4 보기", true],
    ["?region=NOPE", "모두 보기", false],
  ])(
    "StrictMode에서 두 번 실행돼도 처음 주소 %s 를 바르게 맞춘다",
    async (search, title, isKept) => {
      const container = document.createElement("div");
      document.body.append(container);
      const app = () => <StrictMode>{ui(REGIONS)}</StrictMode>;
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
    render(ui(REGIONS));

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
    container.innerHTML = renderToString(ui(REGIONS));
    expect(container).toHaveTextContent("장소1");
    window.history.replaceState(null, "", "/explore?region=R4&startDate=x");
    const onRecoverableError = vi.fn();

    const root = await act(async () =>
      hydrateRoot(container, ui(REGIONS), { onRecoverableError }),
    );

    await waitFor(() => expect(heading()).toBe("지역4 보기"));
    expect(onRecoverableError).not.toHaveBeenCalled();
    expect(window.location.search).toBe("?region=R4&startDate=x");
    act(() => root.unmount());
    container.remove();
  });
});
