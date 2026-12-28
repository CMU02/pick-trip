import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/services/apiClient", () => ({
  apiClient: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

import { useAuth } from "@/hooks/useAuth";
import { useMapStageStore } from "@/stores/mapStageStore";
import { useNoticeStore } from "@/stores/noticeStore";
import {
  createAppFrame,
  createItineraryServer,
  failWith,
  GUEST,
  type ItineraryServer,
  MEMBER,
  resetItineraryStores,
  SESSION,
} from "@/test/itineraryServer";
import { mockViewport } from "@/test/viewport";

import { SavedTripsClient } from "./SavedTripsClient";

// 오늘은 2026-07-20이다. 서버의 기간은 일수다.
const TRIPS = {
  hadong: {
    title: "하동 당일치기",
    region: "HADONG",
    travelDate: "2026-08-01",
    duration: 1,
    days: [["a", "b"]],
  },
  yeongju: {
    title: "영주 1박 2일",
    region: "YEONGJU",
    travelDate: "2026-08-15",
    duration: 2,
    days: [
      ["c", "d"],
      ["e", "f"],
    ],
  },
  yecheon: {
    title: "예천 하루",
    region: "YECHEON",
    travelDate: "2026-09-05",
    duration: 1,
    days: [["g", "h"]],
  },
  old: {
    title: "지난 하동",
    region: "HADONG",
    travelDate: "2026-06-06",
    duration: 1,
    days: [["i", "j"]],
  },
};
type TripId = keyof typeof TRIPS;

const LIST = "get /api/v1/itineraries";
const detailKey = (id: TripId) => `get /api/v1/itineraries/${id}`;
const deleteKey = (id: TripId) => `delete /api/v1/itineraries/${id}`;

const summaryOf = (id: TripId) => {
  const { days: _, ...rest } = TRIPS[id];
  return { itineraryId: id, lastModifiedAt: "2026-07-01T00:00:00", ...rest };
};
const detailOf = (id: TripId) => ({
  ...summaryOf(id),
  days: TRIPS[id].days.map((ids, index) => ({
    dayId: `${id}-${index + 1}`,
    dayIndex: index + 1,
    items: ids.map((contentId, order) => ({
      itemId: `item-${contentId}`,
      contentId,
      title: `장소 ${contentId}`,
      order: order + 1,
      reason: "",
      pinned: false,
    })),
  })),
});

let server: ItineraryServer;
let setWidth: (width: number) => void;

function saveTrips(...ids: TripId[]) {
  server.answers[LIST] = () => ids.map(summaryOf);
}

const open = () => render(<SavedTripsClient />, { wrapper: createAppFrame() });

const viewLink = (id: TripId) =>
  screen.getByRole("link", { name: `${TRIPS[id].title} 일정 보기` });
const deleteButton = (id: TripId) =>
  screen.getByRole("button", { name: `${TRIPS[id].title} 지우기` });
const card = (id: TripId) => viewLink(id).closest("article") as HTMLElement;
const shownTitles = () =>
  screen.queryAllByRole("heading", { level: 2 }).map((h) => h.textContent);
const tab = (name: RegExp) => screen.getByRole("button", { name });
const heading = () =>
  screen.getByRole("heading", { level: 1, name: "저장한 일정" });
const scene = () => useMapStageStore.getState().scene;
const isBlank = () => useMapStageStore.getState().blankOwner === "saved";
const pinned = () =>
  scene()
    ?.pins.map((pin) => pin.content.id)
    .join("");
const notice = () => useNoticeStore.getState().notice?.text;
const wait = (ms: number) =>
  act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)));

let auth: ReturnType<typeof useAuth>;
function AuthProbe() {
  auth = useAuth();
  return null;
}

/** 카드가 보이고 첫 일정이 지도에 놓일 때까지 기다린다. */
async function openReady(first = "ab") {
  const view = open();
  await waitFor(() => expect(pinned()).toBe(first));
  return view;
}

async function askDelete(id: TripId) {
  await userEvent.click(deleteButton(id));
  return screen.getByRole("alertdialog", { name: "일정을 지울까요?" });
}
const confirmDelete = () =>
  userEvent.click(screen.getByRole("button", { name: "지우기" }));

beforeEach(() => {
  resetItineraryStores();
  setWidth = mockViewport(1440);
  server = createItineraryServer();
  for (const id of Object.keys(TRIPS) as TripId[]) {
    server.answers[detailKey(id)] = () => detailOf(id);
    server.answers[deleteKey(id)] = () => "";
  }
  saveTrips("old", "yecheon", "hadong", "yeongju");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("상태", () => {
  it("세션과 목록을 받는 동안에는 자리표시를 두고, 비었다고 하지 않는다", async () => {
    const release = server.hold(LIST);
    open();

    expect(screen.getByRole("status")).toHaveTextContent(
      "저장한 일정을 불러오고 있어요",
    );
    await waitFor(() => expect(server.sent(LIST)).toHaveLength(1));
    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(heading()).toBeInTheDocument();
    expect(isBlank()).toBe(false);

    await release();
    expect(await screen.findByText("하동 당일치기")).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("비회원에게는 로그인하면 보인다고 알리고 목록을 묻지 않는다", async () => {
    server.answers[SESSION] = () => GUEST;
    open();

    expect(
      await screen.findByText("로그인하면 저장한 일정이 보여요"),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "로그인하기" })).toHaveAttribute(
      "href",
      "/login?next=/itineraries",
    );
    expect(server.sent(LIST)).toHaveLength(0);
  });

  it("없으면 장소를 둘러보게 하고 지도 자리를 없앤다", async () => {
    saveTrips();
    const { unmount } = open();

    expect(
      await screen.findByText("아직 저장한 일정이 없어요"),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "장소 둘러보기" })).toHaveAttribute(
      "href",
      "/explore",
    );
    expect(isBlank()).toBe(true);

    unmount();
    expect(isBlank()).toBe(false);
  });

  it("받지 못하면 없는 것과 다르게 알리고, 다시 시도하면 다시 묻는다", async () => {
    server.answers[LIST] = failWith("INTERNAL_ERROR");
    open();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "저장한 일정을 불러오지 못했어요",
    );
    expect(
      screen.queryByText("아직 저장한 일정이 없어요"),
    ).not.toBeInTheDocument();
    expect(isBlank()).toBe(true);

    const before = server.sent(LIST).length;
    saveTrips("hadong");
    const release = server.hold(LIST);
    const retry = screen.getByRole("button", { name: "다시 시도" });
    await userEvent.click(retry);
    await waitFor(() => expect(retry).toHaveAttribute("aria-disabled", "true"));
    await userEvent.click(retry);
    expect(server.sent(LIST)).toHaveLength(before + 1);
    expect(retry).toHaveFocus();

    await release();
    await screen.findByText("하동 당일치기");
    // 누른 버튼이 사라졌다.
    await waitFor(() => expect(heading()).toHaveFocus());
    expect(isBlank()).toBe(false);
  });

  it("휴대폰에서 쓸 내 정보로 가는 링크를 둔다", () => {
    open();
    expect(
      screen.getByRole("link", { name: "내 정보로 돌아가기" }),
    ).toHaveAttribute("href", "/mypage");
  });
});

describe("탭과 카드", () => {
  it("다가오는 여행을 이른 차례로 먼저 보이고, 지난 여행을 나눈다", async () => {
    await openReady();

    expect(tab(/^다가오는 여행 3$/)).toHaveAttribute("aria-pressed", "true");
    expect(tab(/^지난 여행 1$/)).toHaveAttribute("aria-pressed", "false");
    expect(shownTitles()).toEqual([
      "하동 당일치기",
      "영주 1박 2일",
      "예천 하루",
    ]);
    expect(
      screen.getByText("영주 · 8월 15일(토)~16일(일) · 1박 2일"),
    ).toBeInTheDocument();

    await userEvent.click(tab(/^지난 여행/));
    expect(shownTitles()).toEqual(["지난 하동"]);
    await waitFor(() => expect(pinned()).toBe("ij"));
  });

  it("지난 여행만 있으면 지난 여행부터 보이고, 빈 탭은 비었다고 알리며 지도를 비운다", async () => {
    saveTrips("old");
    await openReady("ij");
    expect(tab(/^지난 여행 1$/)).toHaveAttribute("aria-pressed", "true");

    await userEvent.click(tab(/^다가오는 여행 0$/));
    expect(screen.getByText("다가오는 여행이 없어요")).toBeInTheDocument();
    expect(scene()).toBeNull();
    // 다른 탭에는 일정이 있으므로 지도 자리는 남긴다.
    expect(isBlank()).toBe(false);

    await userEvent.click(tab(/^지난 여행/));
    await waitFor(() => expect(pinned()).toBe("ij"));
  });

  it("지난 여행이 없으면 그 탭에서 없다고 알린다", async () => {
    saveTrips("hadong");
    await openReady();
    await userEvent.click(tab(/^지난 여행 0$/));
    expect(screen.getByText("지난 여행이 없어요")).toBeInTheDocument();
  });

  it("카드는 일정으로 가고, 탭 키는 보기·공유·지우기에서만 멈춘다", async () => {
    saveTrips("hadong");
    await openReady();

    const links = [...card("hadong").querySelectorAll("a")];
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/itineraries/hadong",
      "/itineraries/hadong",
    ]);

    tab(/^지난 여행/).focus();
    const stops: (string | null)[] = [];
    for (let i = 0; i < 3; i += 1) {
      await userEvent.tab();
      stops.push(document.activeElement?.getAttribute("aria-label") ?? null);
    }
    expect(stops).toEqual([
      "하동 당일치기 일정 보기",
      "하동 당일치기 공유하기",
      "하동 당일치기 지우기",
    ]);
  });
});

describe("지도에 보이기", () => {
  it("처음에는 첫 카드를, 초점이 들어오면 그 카드를 보이고 표시한다", async () => {
    await openReady();
    expect(card("hadong")).toHaveClass("border-primary");

    act(() => viewLink("yeongju").focus());
    await waitFor(() => expect(pinned()).toBe("cdef"));

    expect(scene()?.owner).toBe("saved");
    expect(scene()?.pins.map((pin) => pin.number)).toEqual([1, 2, 3, 4]);
    expect(card("yeongju")).toHaveClass("border-primary");
    expect(card("hadong")).not.toHaveClass("border-primary");
  });

  it("빠르게 훑으면 마지막 카드만 받는다", async () => {
    await openReady();

    fireEvent.mouseEnter(card("yeongju"));
    fireEvent.mouseEnter(card("yecheon"));
    await waitFor(() => expect(pinned()).toBe("gh"));

    expect(server.sent(detailKey("yecheon"))).toHaveLength(1);
    expect(server.sent(detailKey("yeongju"))).toHaveLength(0);
  });

  it("상세와 좌표를 받을 때까지 앞 일정을 그대로 둔다", async () => {
    await openReady();
    const releaseDetail = server.hold(detailKey("yeongju"));
    const releasePlace = server.hold("get /api/v1/contents/c");

    fireEvent.mouseEnter(card("yeongju"));
    await waitFor(() =>
      expect(server.sent(detailKey("yeongju"))).toHaveLength(1),
    );
    expect(pinned()).toBe("ab");

    await releaseDetail();
    await waitFor(() =>
      expect(server.sent("get /api/v1/contents/c")).toHaveLength(1),
    );
    await wait(20);
    expect(pinned()).toBe("ab");
    // 지도에 있는 것은 아직 앞 카드다.
    expect(card("hadong")).toHaveClass("border-primary");

    await releasePlace();
    await waitFor(() => expect(pinned()).toBe("cdef"));
    expect(card("yeongju")).toHaveClass("border-primary");
  });

  it("상세를 받지 못하면 앞 일정을 남기지 않고, 다른 카드로 가면 다시 보인다", async () => {
    saveTrips("hadong", "yeongju");
    server.answers[detailKey("yeongju")] = failWith("INTERNAL_ERROR");
    await openReady();

    act(() => viewLink("yeongju").focus());
    await waitFor(() => expect(scene()).toBeNull());
    expect(card("hadong")).not.toHaveClass("border-primary");

    act(() => viewLink("hadong").focus());
    await waitFor(() => expect(pinned()).toBe("ab"));
  });

  it("탭을 바꿨다 돌아오면 첫 카드로 다시 잡는다", async () => {
    await openReady();
    fireEvent.mouseEnter(card("yeongju"));
    await waitFor(() => expect(pinned()).toBe("cdef"));

    await userEvent.click(tab(/^지난 여행/));
    await waitFor(() => expect(pinned()).toBe("ij"));
    await userEvent.click(tab(/^다가오는 여행/));
    await waitFor(() => expect(pinned()).toBe("ab"));
  });

  it("화면을 떠나면 장면을 치운다", async () => {
    const { unmount } = await openReady();
    unmount();
    expect(scene()).toBeNull();
  });

  it("휴대폰에서는 상세를 미리 받지도, 장면을 놓지도 않는다", async () => {
    setWidth(390);
    open();
    await screen.findByText("하동 당일치기");
    act(() => viewLink("yeongju").focus());
    await wait(300);

    expect(scene()).toBeNull();
    expect(server.sent(detailKey("hadong"))).toHaveLength(0);
    expect(server.sent(detailKey("yeongju"))).toHaveLength(0);
    expect(card("yeongju")).not.toHaveClass("border-primary");
  });

  it("보다가 폭을 휴대폰만큼 줄이면 장면을 치운다", async () => {
    await openReady();
    act(() => setWidth(390));
    expect(scene()).toBeNull();
  });
});

describe("지우기", () => {
  it("되돌릴 수 없다고 묻고, 취소하면 그대로 두고 누른 버튼으로 돌아간다", async () => {
    await openReady();
    const dialog = await askDelete("yeongju");
    expect(dialog).toHaveTextContent(
      "‘영주 1박 2일’ 일정을 지우면 되돌릴 수 없어요. 이 일정을 공유한 링크도 더는 열리지 않아요.",
    );

    await userEvent.click(screen.getByRole("button", { name: "취소" }));
    await waitFor(() => expect(deleteButton("yeongju")).toHaveFocus());
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(server.sent(deleteKey("yeongju"))).toHaveLength(0);
  });

  it("지우면 알리고, 초점은 다음 카드로 간다", async () => {
    await openReady();
    await askDelete("hadong");
    await confirmDelete();

    await waitFor(() => expect(viewLink("yeongju")).toHaveFocus());
    expect(notice()).toBe("일정을 지웠어요");
    expect(server.sent(deleteKey("hadong"))).toHaveLength(1);
    expect(shownTitles()).toEqual(["영주 1박 2일", "예천 하루"]);
    expect(tab(/^다가오는 여행 2$/)).toBeInTheDocument();
    await waitFor(() => expect(pinned()).toBe("cdef"));
  });

  it("다음 카드가 없으면 초점은 제목으로 가고, 지도는 첫 카드로 돌아간다", async () => {
    await openReady();
    fireEvent.mouseEnter(card("yecheon"));
    await waitFor(() => expect(pinned()).toBe("gh"));
    await askDelete("yecheon");
    await confirmDelete();

    await waitFor(() => expect(heading()).toHaveFocus());
    await waitFor(() => expect(pinned()).toBe("ab"));
  });

  it("고른 탭의 마지막 일정을 지우면 그 탭이 비었다고 알린다", async () => {
    saveTrips("hadong", "old");
    await openReady();
    await askDelete("hadong");
    await confirmDelete();

    expect(
      await screen.findByText("다가오는 여행이 없어요"),
    ).toBeInTheDocument();
    await waitFor(() => expect(heading()).toHaveFocus());
    expect(scene()).toBeNull();
  });

  it("하나 남은 일정을 지우면 빈 화면이 되고 초점은 제목으로 간다", async () => {
    saveTrips("hadong");
    await openReady();
    await askDelete("hadong");
    await confirmDelete();

    expect(
      await screen.findByText("아직 저장한 일정이 없어요"),
    ).toBeInTheDocument();
    await waitFor(() => expect(heading()).toHaveFocus());
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(scene()).toBeNull();
    expect(isBlank()).toBe(true);
  });

  it("이미 다른 기기에서 지운 일정이면 지운 것으로 본다", async () => {
    await openReady();
    server.answers[deleteKey("hadong")] = failWith(
      "ITINERARY_NOT_FOUND",
      "일정을 찾을 수 없습니다.",
      404,
    );
    await askDelete("hadong");
    await confirmDelete();

    await waitFor(() => expect(notice()).toBe("일정을 지웠어요"));
    expect(shownTitles()).not.toContain("하동 당일치기");
  });

  it("실패하면 창을 연 채 까닭을 알리고, 다시 누를 수 있다", async () => {
    await openReady();
    const answer = server.answers[deleteKey("hadong")];
    server.answers[deleteKey("hadong")] = failWith("INTERNAL_ERROR");
    await askDelete("hadong");
    await confirmDelete();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "지우지 못했어요. 잠시 후 다시 시도해 주세요.",
    );
    expect(screen.getByRole("button", { name: "지우기" })).toHaveFocus();
    expect(notice()).toBeUndefined();

    server.answers[deleteKey("hadong")] = answer;
    await confirmDelete();
    await waitFor(() => expect(notice()).toBe("일정을 지웠어요"));
  });

  it("실패한 뒤 닫고 다른 일정을 물으면 앞의 실패를 보이지 않는다", async () => {
    await openReady();
    server.answers[deleteKey("hadong")] = failWith("INTERNAL_ERROR");
    await askDelete("hadong");
    await confirmDelete();
    await screen.findByRole("alert");
    await userEvent.click(screen.getByRole("button", { name: "취소" }));

    await askDelete("yeongju");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("지우는 동안에는 닫히지 않고 두 번 지우지 않는다", async () => {
    await openReady();
    const release = server.hold(deleteKey("hadong"));
    await askDelete("hadong");
    await confirmDelete();

    const deleting = await screen.findByRole("button", { name: "지우는 중" });
    const cancel = screen.getByRole("button", { name: "취소" });
    expect(deleting).toHaveAttribute("aria-disabled", "true");
    expect(cancel).toHaveAttribute("aria-disabled", "true");
    expect(deleting).toHaveFocus();

    await userEvent.keyboard("{Escape}");
    await userEvent.click(cancel);
    await userEvent.click(deleting);
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    expect(server.sent(deleteKey("hadong"))).toHaveLength(1);

    await release();
    await waitFor(() =>
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument(),
    );
  });

  it("묻는 사이 다른 회원이 되면 앞 회원의 일정을 묻던 창을 닫는다", async () => {
    render(
      <>
        <AuthProbe />
        <SavedTripsClient />
      </>,
      { wrapper: createAppFrame() },
    );
    await waitFor(() => expect(pinned()).toBe("ab"));
    server.answers[deleteKey("hadong")] = failWith("INTERNAL_ERROR");
    await askDelete("hadong");
    await confirmDelete();
    await screen.findByRole("alert");
    const [firstSession, firstList] = [
      server.answers[SESSION],
      server.answers[LIST],
    ];

    server.answers[SESSION] = () => ({
      accessToken: "token-2",
      user: { ...MEMBER.user, uid: "uid-2" },
    });
    server.answers[LIST] = () => [];
    await act(async () => {
      await auth.refresh();
    });

    await waitFor(() =>
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument(),
    );

    server.answers[SESSION] = firstSession;
    server.answers[LIST] = firstList;
    await act(async () => {
      await auth.refresh();
    });
    await waitFor(() => expect(pinned()).toBe("ab"));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    await askDelete("hadong");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("앞 회원이 지우던 중에 바뀌어도 다음 회원의 창은 잠기지 않는다", async () => {
    render(
      <>
        <AuthProbe />
        <SavedTripsClient />
      </>,
      { wrapper: createAppFrame() },
    );
    await waitFor(() => expect(pinned()).toBe("ab"));
    server.answers[deleteKey("hadong")] = failWith("INTERNAL_ERROR");
    const release = server.hold(deleteKey("hadong"));
    await askDelete("hadong");
    await confirmDelete();
    await screen.findByRole("button", { name: "지우는 중" });

    server.answers[SESSION] = () => ({
      accessToken: "token-2",
      user: { ...MEMBER.user, uid: "uid-2" },
    });
    await act(async () => {
      await auth.refresh();
    });
    await screen.findByRole("button", { name: "영주 1박 2일 지우기" });
    await askDelete("yeongju");
    expect(screen.getByRole("button", { name: "지우기" })).toHaveAttribute(
      "aria-disabled",
      "false",
    );

    await release();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
