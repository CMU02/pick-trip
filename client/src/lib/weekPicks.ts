import type { Content, ContentCategory } from "@/types/content";
import { REGIONS, type Region } from "@/types/region";

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
// 1970-01-01은 목요일이라 월요일(1970-01-05) 기준으로 맞춘다. 한국 시간으로
// 월요일 0시에 바뀌도록 9시간을 더한다.
const MONDAY_OFFSET_MS = 4 * 24 * 60 * 60 * 1000;
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

export const WEEK_PICK_COUNT = 6;
const MAX_PER_CATEGORY = 2;

export function weekIndex(now: Date): number {
  return Math.floor(
    (now.getTime() + KST_OFFSET_MS - MONDAY_OFFSET_MS) / WEEK_MS,
  );
}

// 백엔드 목록은 한 번에 20개라, 지역이 한 바퀴 돌 때마다 다음 묶음을 받는다.
const PAGE_COUNT = 3;

export function weekPage(now: Date): number {
  return Math.floor(weekIndex(now) / REGIONS.length) % PAGE_COUNT;
}

// 한국 날짜(YYYY-MM-DD). 서버 시간대가 UTC여도 새벽에 어제가 되지 않게 한다.
export function koreanDate(now: Date): string {
  return new Date(now.getTime() + KST_OFFSET_MS).toISOString().split("T")[0];
}

// 지역이 매주 돌아가며 소개된다. 지역이 늘어도 그대로 쓴다.
export function weekRegion(now: Date): Region {
  return REGIONS[weekIndex(now) % REGIONS.length];
}

// 앞쪽일수록 크게 보이므로 풍경이 먼저 오게 한다.
const CATEGORY_TURNS: (ContentCategory | undefined)[] = [
  "NATURE",
  "FOOD",
  "CULTURE",
  "FESTIVAL",
  "ATTRACTION",
  "EXPERIENCE",
  undefined,
];

// 매장은 빼고 사진이 있는 곳만, 같은 종류가 몰리지 않게 한 종류씩 돌아가며 고른다.
export function pickWeekContents(contents: Content[]): Content[] {
  const withPhoto = contents.filter(
    (content) => content.imageUrl && !content.everydayStore,
  );
  const queues = CATEGORY_TURNS.map((category) =>
    withPhoto.filter((content) => content.category === category),
  );
  const picked: Content[] = [];
  for (let turn = 0; turn < MAX_PER_CATEGORY; turn++) {
    for (const queue of queues) {
      if (queue[turn]) picked.push(queue[turn]);
    }
  }
  return picked.slice(0, WEEK_PICK_COUNT);
}

// "경상남도 하동군 화개면 탑리" → "화개면". 읍·면·동이 없으면 빈 문자열.
export function townOf(address: string): string {
  return address.split(/\s+/).find((part) => /^\S+[읍면동]$/.test(part)) ?? "";
}
