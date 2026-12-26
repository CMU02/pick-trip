import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type {
  DamiPart,
  DamiPlace,
  DamiSnapshot,
  DamiSurface,
} from "@/types/dami";

import { DamiSurfaceView } from "./DamiSurfaceView";

const TODAY = "2027-01-03";

const place = (id: string, name: string): DamiPlace => ({
  content: {
    id,
    name,
    region: "HADONG",
    imageUrl: null,
    address: "하동",
    latitude: 35,
    longitude: 127,
  },
  reason: "",
});

const surface = (parts: DamiPart[]): DamiSurface => ({
  surfaceId: "s",
  parts,
  places: { "1": place("1", "가탄마을"), "2": place("2", "악양면") },
  compareFacts: { "1": ["주차 불가능", "상시 개방"] },
});

const emptySnapshot: DamiSnapshot = {
  trip: {
    region: null,
    tripDate: null,
    companion: null,
    companionNote: null,
    styles: [],
    travelModes: [],
    departTime: null,
  },
  basket: [],
};

type Props = Parameters<typeof DamiSurfaceView>[0];

function setup(parts: DamiPart[], overrides: Partial<Props> = {}) {
  const props: Props = {
    surface: surface(parts),
    active: true,
    pending: false,
    animate: false,
    isReopened: false,
    snapshot: emptySnapshot,
    basketIds: new Set(),
    numbers: new Map([["1", 1]]),
    showPlanButton: false,
    today: TODAY,
    onDate: vi.fn(),
    onCompanion: vi.fn(),
    onToggle: vi.fn(),
    onAddAll: vi.fn(),
    onAsk: vi.fn(),
    onPlan: vi.fn(),
    ...overrides,
  };
  const view = render(<DamiSurfaceView {...props} />);
  return {
    ...view,
    props,
    user: userEvent.setup(),
    update: (next: Partial<Props>) =>
      view.rerender(<DamiSurfaceView {...props} {...next} />),
  };
}

const day = (label: string) =>
  screen.getByRole("button", { name: new RegExp(`${label} `) });

const withDate = (startDate: string, nights: number): DamiSnapshot => ({
  ...emptySnapshot,
  trip: { ...emptySnapshot.trip, tripDate: { startDate, nights } },
});

describe("DamiSurfaceView 날짜", () => {
  const parts: DamiPart[] = [{ kind: "DatePicker", id: "d" }];

  it("두 번 눌러야 범위를 한 번 알리고, 지난 날은 누를 수 없다", async () => {
    const { props, user } = setup(parts);
    expect(screen.getByText("시작일을 눌러 주세요")).toBeInTheDocument();
    expect(day("1월 2일")).toBeDisabled();

    await user.click(day("1월 9일"));
    expect(screen.getByText("끝나는 날을 눌러 주세요")).toBeInTheDocument();
    expect(props.onDate).not.toHaveBeenCalled();

    await user.click(day("1월 10일"));
    expect(props.onDate).toHaveBeenCalledExactlyOnceWith({
      startDate: "2027-01-09",
      nights: 1,
    });
  });

  it("같은 날을 두 번 누르면 당일치기다", async () => {
    const { props, user } = setup(parts);
    await user.click(day("1월 9일"));
    await user.click(day("1월 9일"));
    expect(props.onDate).toHaveBeenCalledExactlyOnceWith({
      startDate: "2027-01-09",
      nights: 0,
    });
  });

  it("30박을 넘는 날을 누르면 새 시작일로 잡는다", async () => {
    const { props, user } = setup(parts);
    await user.click(day("1월 4일"));
    await user.click(screen.getByRole("button", { name: "다음 달로 이동" }));
    await user.click(day("2월 4일"));
    expect(props.onDate).not.toHaveBeenCalled();
    expect(screen.getByText("끝나는 날을 눌러 주세요")).toBeInTheDocument();

    await user.click(day("2월 5일"));
    expect(props.onDate).toHaveBeenCalledExactlyOnceWith({
      startDate: "2027-02-04",
      nights: 1,
    });
  });

  it("여행 날짜가 밖에서 바뀌면 그 달을 보여 준다", () => {
    const { update } = setup(parts);
    update({ snapshot: withDate("2027-03-05", 2) });
    expect(day("3월 5일")).toBeInTheDocument();
    expect(
      screen.getByText("바꾸려면 시작일을 다시 눌러 주세요"),
    ).toBeInTheDocument();
  });

  it("기다리는 동안에는 날짜를 누를 수 없고 임시 시작일을 버린다", async () => {
    const { props, user, update } = setup(parts);
    await user.click(day("1월 9일"));
    update({ pending: true });
    expect(day("1월 10일")).toBeDisabled();
    await user.click(day("1월 9일"));
    expect(props.onDate).not.toHaveBeenCalled();
    expect(screen.getByText("시작일을 눌러 주세요")).toBeInTheDocument();
  });
});

describe("DamiSurfaceView 부품", () => {
  it("동행은 고른 값만 알리고, 고른 것을 다시 눌러도 해제하지 않는다", async () => {
    const { props, user } = setup(
      [
        {
          kind: "CompanionPicker",
          id: "c",
          options: ["WITH_KIDS", "WITH_PARENTS"],
        },
      ],
      {
        snapshot: {
          ...emptySnapshot,
          trip: { ...emptySnapshot.trip, companion: "WITH_KIDS" },
        },
      },
    );
    await user.click(screen.getByRole("radio", { name: "아이와 함께" }));
    expect(props.onCompanion).not.toHaveBeenCalled();
    await user.click(screen.getByRole("radio", { name: "부모님과 함께" }));
    expect(props.onCompanion).toHaveBeenCalledExactlyOnceWith("WITH_PARENTS");
  });

  it("비교는 추천·사실·이유를 보여 주고 담기를 알린다", async () => {
    const { props, user } = setup([
      {
        kind: "PlaceCompare",
        id: "p",
        placeIds: ["1", "2"],
        recommendId: "1",
        reason: "그늘이 많아요",
      },
    ]);
    expect(screen.getByText("담이 추천")).toBeInTheDocument();
    expect(screen.getByText("주차 불가능")).toBeInTheDocument();
    expect(screen.getByText("이유: 그늘이 많아요")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "악양면 담기" }));
    expect(props.onToggle).toHaveBeenCalledWith(
      expect.objectContaining({ id: "2" }),
    );
  });

  it("없는 장소를 가리키는 카드와 비교는 그리지 않는다", () => {
    setup([
      { kind: "PlaceCard", id: "a", placeIds: ["9"] },
      {
        kind: "PlaceCompare",
        id: "b",
        placeIds: ["1", "9"],
        recommendId: null,
        reason: null,
      },
    ]);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("장소 카드는 일정 만들기 버튼 여부를 따른다", () => {
    setup([{ kind: "PlaceCard", id: "a", placeIds: ["1"] }], {
      showPlanButton: true,
    });
    expect(
      screen.getByRole("button", { name: "이대로 일정 만들기" }),
    ).toBeInTheDocument();
  });

  it("미리보기는 정하지 않은 값을 알리고, 여행 지역의 바구니 장소만 보여 준다", () => {
    const item = (id: string, name: string, region: "HADONG" | "YEONGJU") => ({
      content: { id, name, region, imageUrl: null, address: "" },
      addedAt: 0,
      priority: null,
      desiredStayMinutes: null,
    });
    const { update } = setup([{ kind: "PlanPreview", id: "v" }]);
    expect(screen.getAllByText("아직 안 정함")).toHaveLength(4);

    update({
      snapshot: {
        trip: {
          ...emptySnapshot.trip,
          region: "HADONG",
          tripDate: { startDate: "2027-01-09", nights: 0 },
          companion: "WITH_KIDS",
          travelModes: ["CAR"],
        },
        basket: [
          item("1", "가탄마을", "HADONG"),
          item("3", "부석사", "YEONGJU"),
          item("2", "악양면", "HADONG"),
        ],
      },
    });
    expect(screen.getByText("1월 9일(토) · 당일치기")).toBeInTheDocument();
    expect(screen.getByText("아이와 함께")).toBeInTheDocument();
    expect(screen.getByText("자동차")).toBeInTheDocument();
    expect(screen.getByText("가탄마을, 악양면")).toBeInTheDocument();
  });

  it("미리보기는 고른 동행이 없으면 말한 동행을 보여 준다", () => {
    setup([{ kind: "PlanPreview", id: "v" }], {
      snapshot: {
        ...emptySnapshot,
        trip: { ...emptySnapshot.trip, companionNote: "친구들과" },
      },
    });
    expect(screen.getByText("친구들과")).toBeInTheDocument();
    expect(screen.getAllByText("아직 안 정함")).toHaveLength(3);
  });

  it("묻기 문장과 일정 만들기 버튼을 알리고, 머리말은 한 번만 보인다", async () => {
    const ask = (id: string, question: string): DamiPart => ({
      kind: "AskDami",
      id,
      question,
      userMessage: `${question} 알려 줘`,
    });
    const { props, user } = setup(
      [
        ask("q1", "실내는 어디야?"),
        ask("q2", "주차는 어때?"),
        { kind: "PrimaryButton", id: "b" },
      ],
      { animate: true },
    );
    expect(screen.getAllByText("이어서 물어보기")).toHaveLength(1);
    await user.click(screen.getByRole("button", { name: "주차는 어때?" }));
    expect(props.onAsk).toHaveBeenCalledWith("주차는 어때? 알려 줘");
    await user.click(
      screen.getByRole("button", { name: "이 일정으로 만들기" }),
    );
    expect(props.onPlan).toHaveBeenCalledTimes(1);
  });

  it("지난 답은 조작 버튼을 막는다", () => {
    setup([{ kind: "PrimaryButton", id: "b" }], { active: false });
    expect(
      screen.getByRole("button", { name: "이 일정으로 만들기" }),
    ).toBeDisabled();
  });

  it("다시 연 대화에서는 조건은 못 고치고 담고 묻는 것은 된다", async () => {
    const { props, user } = setup(
      [
        { kind: "CompanionPicker", id: "c", options: ["WITH_KIDS"] },
        { kind: "PlaceCard", id: "a", placeIds: ["1", "2"] },
        { kind: "AskDami", id: "q", question: "주차는?", userMessage: "주차" },
        { kind: "PrimaryButton", id: "b" },
      ],
      { isReopened: true, showPlanButton: true, basketIds: new Set(["2"]) },
    );
    expect(screen.getByRole("radio", { name: "아이와 함께" })).toBeDisabled();
    expect(
      screen.queryByRole("button", { name: /일정/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "악양면 담았어요" }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "가탄마을 담기" }));
    expect(props.onToggle).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole("button", { name: "주차는?" }));
    expect(props.onAsk).toHaveBeenCalledWith("주차");
  });
});
