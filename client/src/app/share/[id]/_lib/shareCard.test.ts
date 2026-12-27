import type { SharedItineraryResponse } from "@/types/itinerary";

import { clampRows, fitTitle, toCardText, toShareCard } from "./shareCard";

function shared(
  title: string,
  duration: number,
  places: string[] = [],
): SharedItineraryResponse {
  return {
    title,
    region: "HADONG",
    travelDate: "2026-10-10",
    duration,
    days: [
      {
        dayId: "day-1",
        dayIndex: 1,
        items: places.map((place, order) => ({
          itemId: `item-${order}`,
          contentId: `c-${order}`,
          title: place,
          order,
          reason: "",
          pinned: false,
        })),
      },
    ],
  };
}

describe("toCardText", () => {
  it("글꼴에 없는 이모지·한자와 그 때문에 빈 괄호를 지운다", () => {
    expect(toCardText("🌸 하동 벚꽃 (河東) 여행 ㅋㅋ", 60)).toBe(
      "하동 벚꽃 여행 ㅋㅋ",
    );
  });

  it("자모가 풀린 한글을 합치고 가운뎃점을 하나로 맞춘다", () => {
    expect(toCardText("하동ㆍ영주".normalize("NFD"), 60)).toBe("하동·영주");
  });
});

describe("toShareCard", () => {
  it("지역·기간·출발일과 겹치지 않는 장소 이름을 담는다", () => {
    expect(
      toShareCard(shared("하동 산책", 1, ["쌍계사", "화개장터", "쌍계사"])),
    ).toEqual({
      title: "하동 산책",
      trip: "하동 · 1박 2일",
      departure: "10월 10일 (토) 출발",
      places: ["쌍계사", "화개장터"],
    });
  });

  it("당일치기이고 제목이 이모지뿐이면 지역과 기간으로 제목을 만든다", () => {
    const card = toShareCard(shared("🌸", 0));

    expect(card.trip).toBe("하동 · 당일치기");
    expect(card.title).toBe("하동 당일치기 여행");
  });
});

describe("toShareCard의 비정상 값", () => {
  it("지나치게 긴 제목과 장소 이름을 자른다", () => {
    const card = toShareCard(shared("가".repeat(5000), 1, ["나".repeat(5000)]));

    expect(card.title).toHaveLength(120);
    expect(card.places[0]).toHaveLength(60);
  });

  it("날짜 형식이 어긋나도 글꼴에 없는 글자를 남기지 않는다", () => {
    const card = toShareCard({ ...shared("하동", 1), travelDate: "🌸 미정" });

    expect(card.departure).toBe("미정 출발");
  });
});

describe("fitTitle", () => {
  const sizes = [
    { fontSize: 76, maxLines: 2 },
    { fontSize: 50, maxLines: 4 },
  ];

  it("짧은 제목은 가장 큰 크기로 쓴다", () => {
    expect(fitTitle("하동 산책", sizes, 424)).toEqual({
      fontSize: 76,
      lines: 1,
      rows: ["하동 산책"],
      breaksWords: false,
    });
  });

  it("줄 수를 넘는 긴 제목은 작은 크기로 내린다", () => {
    const layout = fitTitle(
      "부모님 모시고 천천히 걷는 하동 녹차밭과 섬진강",
      sizes,
      424,
    );

    expect(layout.fontSize).toBe(50);
  });

  it("기간은 줄이 갈리지 않는다", () => {
    const { rows } = fitTitle(
      "부모님과 천천히 걷는 영주 1박 2일",
      [{ fontSize: 64, maxLines: 3 }],
      424,
    );

    expect(rows).toEqual(["부모님과 천천히", "걷는 영주", "1박 2일"]);
  });

  it("한 줄보다 긴 낱말은 글자 단위로 끊는다", () => {
    expect(
      fitTitle("하동녹차밭과섬진강벚꽃길여행", sizes, 424).breaksWords,
    ).toBe(true);
  });
});

describe("clampRows", () => {
  it("줄 수를 넘으면 말줄임표까지 칸 안에 들어오게 줄인다", () => {
    const rows = ["가을 하동", "무섬마을 회룡포", "삼강주막"];
    const layout = { fontSize: 50, lines: 3, rows, breaksWords: false };

    expect(clampRows(layout, 2, 340)).toEqual(["가을 하동", "무섬마을 회룡…"]);
    expect(clampRows(layout, 3, 340)).toEqual(rows);
  });
});
