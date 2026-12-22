import { describe, expect, it } from "vitest";

import {
  cameraAt,
  formatClock,
  STORY_QUESTION,
  STORY_STOPS,
  type StageBox,
  storyFrame,
} from "./dayStory";
import { MAP_HEIGHT, MAP_WIDTH } from "./hadongMap";

const FIRST_LEG_RATIO = 0.35;
const PROGRESS = Array.from({ length: 1001 }, (_, i) => i / 1000);
const frameAt = (p: number) => storyFrame(p, FIRST_LEG_RATIO);

const toMinutes = (clock: string) => {
  const [hours, minutes] = clock.split(":").map(Number);
  return hours * 60 + minutes;
};

describe("formatClock", () => {
  it("분을 두 자리 시:분으로 보여 준다", () => {
    expect(formatClock(540)).toBe("09:00");
    expect(formatClock(650)).toBe("10:50");
    expect(formatClock(840)).toBe("14:00");
  });

  it("5분 단위로 반올림하고 시 단위를 넘긴다", () => {
    expect(formatClock(542)).toBe("09:00");
    expect(formatClock(543)).toBe("09:05");
    expect(formatClock(598)).toBe("10:00");
  });
});

describe("storyFrame", () => {
  it("스크롤하면 시계가 09:00에서 14:00까지 뒤로 가지 않고 흐른다", () => {
    const minutes = PROGRESS.map((p) => toMinutes(frameAt(p).clock));

    expect(minutes[0]).toBe(540);
    expect(minutes.at(-1)).toBe(840);
    for (let i = 1; i < minutes.length; i += 1) {
      expect(minutes[i]).toBeGreaterThanOrEqual(minutes[i - 1]);
    }
  });

  it("도착하는 순간의 시계가 그 장소의 시각과 같다", () => {
    expect(frameAt(0).clock).toBe(STORY_STOPS[0].time);
    expect(frameAt(0.44).clock).toBe(STORY_STOPS[1].time);
    expect(frameAt(0.72).clock).toBe(STORY_STOPS[2].time);
  });

  it.each([
    [0, STORY_STOPS[0].name, 0, false, "neutral"],
    [0.28, STORY_STOPS[0].name, 0, false, "happy"],
    [0.36, "악양면으로 가는 길, 차로 20분", 0, false, "neutral"],
    [0.5, STORY_STOPS[1].name, 1, false, "happy"],
    [0.6, "고하버거로 가는 길, 차로 40분", 1, false, "neutral"],
    [0.73, STORY_STOPS[2].name, 2, false, "happy"],
    [0.8, STORY_STOPS[2].name, 2, false, "cheer"],
    [0.84, "세 곳을 모두 돌았어요", 2, true, "cheer"],
    [1, "세 곳을 모두 돌았어요", 2, true, "cheer"],
  ])("진행도 %s에서는 '%s' 장면이다", (p, caption, stopIndex, isDone, mood) => {
    expect(frameAt(p)).toMatchObject({ caption, stopIndex, isDone, mood });
  });

  it("장소 핀이 순서대로 하나씩 나타난다", () => {
    expect(frameAt(0.1).pins).toEqual([false, false, false]);
    expect(frameAt(0.11).pins).toEqual([true, false, false]);
    expect(frameAt(0.13).pins).toEqual([true, true, false]);
    expect(frameAt(0.15).pins).toEqual([true, true, true]);
  });

  it("지나온 길은 0에서 첫 구간 비율을 거쳐 1까지 줄지 않고 늘어난다", () => {
    const ratios = PROGRESS.map((p) => frameAt(p).routeRatio);

    expect(ratios[0]).toBe(0);
    expect(frameAt(0.49).routeRatio).toBeCloseTo(FIRST_LEG_RATIO);
    expect(ratios.at(-1)).toBeCloseTo(1);
    for (let i = 1; i < ratios.length; i += 1) {
      expect(ratios[i]).toBeGreaterThanOrEqual(ratios[i - 1]);
    }
  });

  it("처음에 질문이 한 글자씩 써지고 뒤이어 답이 나온다", () => {
    const typed = PROGRESS.map((p) => frameAt(p).typedQuestion);

    expect(typed[0]).toBe("");
    expect(frameAt(0.03).typedQuestion.length).toBeGreaterThan(0);
    expect(frameAt(0.03).typedQuestion.length).toBeLessThan(
      STORY_QUESTION.length,
    );
    expect(frameAt(0.055).typedQuestion).toBe(STORY_QUESTION);
    for (let i = 1; i < typed.length; i += 1) {
      expect(typed[i].startsWith(typed[i - 1])).toBe(true);
    }
    expect(frameAt(0.06).hasAnswer).toBe(false);
    expect(frameAt(0.08).hasAnswer).toBe(true);
    expect(frameAt(0.1).isTalking).toBe(true);
    expect(frameAt(0.2).isTalking).toBe(false);
  });
});

describe("cameraAt", () => {
  const boxes: [string, StageBox][] = [
    [
      "데스크톱",
      {
        width: 1440,
        mapHeight: 820,
        focus: { x: 920, y: 410 },
        fitWidth: 780,
        fitHeight: 630,
        isNarrow: false,
      },
    ],
    [
      "지도보다 넓은 데스크톱",
      {
        width: 2560,
        mapHeight: 1300,
        focus: { x: 1500, y: 650 },
        fitWidth: 1800,
        fitHeight: 1110,
        isNarrow: false,
      },
    ],
    [
      "모바일",
      {
        width: 390,
        mapHeight: 420,
        focus: { x: 195, y: 218 },
        fitWidth: 320,
        fitHeight: 300,
        isNarrow: true,
      },
    ],
  ];
  const riders = [
    ...STORY_STOPS,
    { x: 0, y: 0 },
    { x: MAP_WIDTH, y: MAP_HEIGHT },
  ];

  it.each(boxes)("%s 화면에서 지도 바깥 빈 곳이 보이지 않는다", (_, box) => {
    for (const rider of riders) {
      for (const zoom of [0, 0.25, 0.5, 0.75, 1]) {
        const { x, y, scale } = cameraAt(box, rider, zoom);

        expect(x).toBeLessThanOrEqual(0);
        expect(y).toBeLessThanOrEqual(0);
        expect(x + MAP_WIDTH * scale).toBeGreaterThanOrEqual(box.width - 1e-6);
        expect(y + MAP_HEIGHT * scale).toBeGreaterThanOrEqual(
          box.mapHeight - 1e-6,
        );
      }
    }
  });

  it.each(boxes)("%s 화면에서 담이를 따라갈 때 지도가 더 커진다", (_, box) => {
    const rider = STORY_STOPS[1];

    expect(cameraAt(box, rider, 1).scale).toBeGreaterThan(
      cameraAt(box, rider, 0).scale,
    );
  });
});
