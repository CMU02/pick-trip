import type { DamiMood } from "@/components/DamiFace";

import { MAP_HEIGHT, MAP_WIDTH, type MapPoint } from "./hadongMap";

// 스크롤 진행도(0~1) 하나로 "하루 따라가기" 한 장면을 계산한다. 화면을 그리는
// 쪽(DayStory)은 이 값을 DOM에 옮기기만 하고, 시각과 순서는 여기서 정한다.

export interface StoryStop extends MapPoint {
  time: string;
  name: string;
  note?: string;
  imageUrl: string;
}

export const STORY_QUESTION = "하동 당일치기, 아이와 함께 가요";

export const STORY_STOPS: StoryStop[] = [
  {
    time: "09:00",
    name: "가탄마을",
    x: 713.9,
    y: 311.5,
    imageUrl:
      "https://tong.visitkorea.or.kr/cms/resource/12/3530912_image2_1.jpg",
  },
  {
    time: "10:50",
    name: "악양면 [슬로시티]",
    x: 840.4,
    y: 451.9,
    imageUrl:
      "https://tong.visitkorea.or.kr/cms/resource/29/3589529_image2_1.jpg",
  },
  {
    time: "13:00",
    name: "고하버거 하동본점",
    note: "점심",
    x: 1209.6,
    y: 862.6,
    imageUrl:
      "https://tong.visitkorea.or.kr/cms/resource/80/2841680_image2_1.JPG",
  },
];

// 진행도 구간. 이동하는 두 구간 사이에 각 장소에 머무는 시간이 있다.
const FIRST_DRIVE = [0.32, 0.44] as const;
const SECOND_DRIVE = [0.54, 0.72] as const;
const ALL_DONE = 0.84;

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function portion(p: number, from: number, to: number): number {
  return clamp01((p - from) / (to - from));
}

function ease(t: number): number {
  return t * t * (3 - 2 * t);
}

function mix(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function isBetween(p: number, [from, to]: readonly [number, number]): boolean {
  return p > from && p < to;
}

function minutesAt(p: number): number {
  if (p < 0.32) return mix(540, 630, portion(p, 0.24, 0.32));
  if (p < 0.44) return mix(630, 650, portion(p, 0.32, 0.44));
  if (p < 0.54) return mix(650, 740, portion(p, 0.44, 0.54));
  if (p < 0.72) return mix(740, 780, portion(p, 0.54, 0.72));
  return mix(780, 840, portion(p, 0.74, ALL_DONE));
}

export function formatClock(minutes: number): string {
  const rounded = Math.round(minutes / 5) * 5;
  const hours = String(Math.floor(rounded / 60)).padStart(2, "0");
  return `${hours}:${String(rounded % 60).padStart(2, "0")}`;
}

export interface StoryFrame {
  clock: string;
  caption: string;
  stopIndex: number;
  isDone: boolean;
  isDriving: boolean;
  mood: DamiMood;
  // 길 전체 중 지나온 비율. firstLegRatio를 받아 구간별로 나눠 움직인다.
  routeRatio: number;
  pins: boolean[];
  isTalking: boolean;
  typedQuestion: string;
  hasAnswer: boolean;
  // 0이면 하동 전체, 1이면 담이를 가까이 따라간다.
  zoom: number;
  riderScale: number;
}

export function storyFrame(p: number, firstLegRatio: number): StoryFrame {
  const onFirstDrive = isBetween(p, FIRST_DRIVE);
  const onSecondDrive = isBetween(p, SECOND_DRIVE);
  const isDriving = onFirstDrive || onSecondDrive;
  const isDone = p >= ALL_DONE;
  const stopIndex = p < 0.4 ? 0 : p < 0.68 ? 1 : 2;

  let caption = STORY_STOPS[stopIndex].name;
  if (isDone) caption = "세 곳을 모두 돌았어요";
  else if (onFirstDrive) caption = "악양면으로 가는 길, 차로 20분";
  else if (onSecondDrive) caption = "고하버거로 가는 길, 차로 40분";

  let mood: DamiMood = "happy";
  if (p > 0.74) mood = "cheer";
  else if (isDriving || p < 0.24) mood = "neutral";

  return {
    clock: formatClock(minutesAt(p)),
    caption,
    stopIndex,
    isDone,
    isDriving,
    mood,
    routeRatio:
      firstLegRatio * ease(portion(p, ...FIRST_DRIVE)) +
      (1 - firstLegRatio) * ease(portion(p, ...SECOND_DRIVE)),
    pins: STORY_STOPS.map((_, i) => p > 0.1 + i * 0.022),
    isTalking: p > 0.002 && p < 0.17,
    typedQuestion: STORY_QUESTION.slice(
      0,
      Math.round(STORY_QUESTION.length * portion(p, 0.004, 0.055)),
    ),
    hasAnswer: p > 0.07,
    zoom: ease(portion(p, 0.17, 0.27)) * (1 - ease(portion(p, ALL_DONE, 0.95))),
    riderScale: p > 0.18 ? ease(portion(p, 0.18, 0.22)) : 0,
  };
}

export interface StageBox {
  width: number;
  // 지도가 보이는 높이. 모바일에서는 아래 패널이 가리는 만큼 뺀다.
  mapHeight: number;
  // 길과 장소를 가운데 두고 싶은 지점과, 길 전체가 들어가야 하는 크기.
  focus: MapPoint;
  fitWidth: number;
  fitHeight: number;
  isNarrow: boolean;
}

export interface Camera {
  x: number;
  y: number;
  scale: number;
}

// 지도 가장자리가 무대 안으로 들어오지 않는 범위에서 카메라를 옮긴다.
export function cameraAt(box: StageBox, rider: MapPoint, zoom: number): Camera {
  const cover = Math.max(box.width / MAP_WIDTH, box.mapHeight / MAP_HEIGHT);
  const wide = Math.max(
    cover,
    Math.min(box.fitWidth / 575, box.fitHeight / 580),
  );
  // 아주 큰 화면에서는 전체 보기 배율이 이미 커서, 따라갈 때 더 멀어지지 않게 한다.
  const close = Math.max(cover, wide * 1.2, box.isNarrow ? 1.25 : 1.75);
  const scale = wide * (close / wide) ** zoom;
  const centerX = mix(box.isNarrow ? 940 : 985, rider.x, zoom);
  const centerY = mix(585, rider.y, zoom);

  return {
    scale,
    x: Math.min(
      0,
      Math.max(box.width - MAP_WIDTH * scale, box.focus.x - centerX * scale),
    ),
    y: Math.min(
      0,
      Math.max(
        box.mapHeight - MAP_HEIGHT * scale,
        box.focus.y - centerY * scale,
      ),
    ),
  };
}
