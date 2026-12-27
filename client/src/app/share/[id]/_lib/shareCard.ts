import { formatDayDate, formatDuration } from "@/lib/itinerary";
import type { SharedItineraryResponse } from "@/types/itinerary";
import { REGION_LABELS } from "@/types/region";

export const SHARE_CARD_SIZE = { width: 1200, height: 630 };

export interface ShareCard {
  title: string;
  /** "하동 · 1박 2일" */
  trip: string;
  /** "10월 10일 (토) 출발" */
  departure: string;
  places: string[];
}

// 카드용 글꼴(Paperlogy-6SemiBold-og.woff)에 담은 글자만 남긴다. 없는 글자가 섞이면
// ImageResponse가 구글 글꼴이나 이모지 그림을 외부에서 받아 온다.
const UNSUPPORTED =
  /[^ -~·À-ÿ\u2013\u2014\u2018\u2019\u201C\u201D…←-↓〈-】ㄱ-ㅣ가-힣]/gu;

// 보이는 양보다 넉넉하다. 비정상으로 긴 글이 줄 수 계산과 그리기를 붙잡지 않게 한다.
const MAX_TITLE_LENGTH = 120;
const MAX_PLACE_LENGTH = 60;

export function toCardText(text: string, maxLength: number): string {
  return (
    text
      // 맥에서 입력한 제목은 자모가 풀려 있어 합치지 않으면 글자가 통째로 빠진다.
      .normalize("NFC")
      .replace(/[ㆍ・‧•∙]/g, "·")
      .replace(/\s+/g, " ")
      .replace(UNSUPPORTED, "")
      // 한자처럼 글꼴에 없는 글자만 들어 있던 괄호는 빈 채로 남기지 않는다.
      .replace(/\(\s*\)|\[\s*\]/g, "")
      .replace(/ {2,}/g, " ")
      .trim()
      .slice(0, maxLength)
  );
}

export function toShareCard(itinerary: SharedItineraryResponse): ShareCard {
  const date =
    formatDayDate(itinerary.travelDate) ?? toCardText(itinerary.travelDate, 20);
  const region = REGION_LABELS[itinerary.region];
  const duration = formatDuration(itinerary.duration);

  return {
    title:
      toCardText(itinerary.title, MAX_TITLE_LENGTH) ||
      `${region} ${duration} 여행`,
    trip: `${region} · ${duration}`,
    departure: `${date} 출발`,
    places: [
      ...new Set(
        itinerary.days.flatMap((day) =>
          day.items.map((item) => toCardText(item.title, MAX_PLACE_LENGTH)),
        ),
      ),
    ].filter(Boolean),
  };
}

export interface TitleLayout {
  fontSize: number;
  lines: number;
  /** 어절로 나눈 줄. breaksWords면 비어 있고 그림 엔진이 글자 단위로 나눈다. */
  rows: string[];
  /** 어절로 끊으면 칸 밖으로 나가는 긴 낱말이 있어 글자 단위로 끊는다. */
  breaksWords: boolean;
}

// Paperlogy SemiBold에 자간 -0.025em을 준 폭의 어림값(em).
function textWidth(text: string): number {
  return [...text].reduce((sum, char) => {
    if (char === " ") return sum + 0.22;
    return sum + (char.charCodeAt(0) < 0x2000 ? 0.62 : 0.87);
  }, 0);
}

function layoutTitle(
  title: string,
  fontSize: number,
  width: number,
): TitleLayout {
  const limit = width / fontSize;
  // "1박 2일"은 줄이 갈리면 읽기 나빠 한 어절로 본다.
  const words = title
    .replace(/(\d박) (\d+일)/g, "$1\u00a0$2")
    .split(" ")
    .map((word) => word.replace("\u00a0", " "));
  if (words.some((word) => textWidth(word) > limit)) {
    const lines = Math.ceil(textWidth(title) / (limit - 1));
    return { fontSize, lines, rows: [], breaksWords: true };
  }

  const rows: string[] = [];
  for (const word of words) {
    const next = rows.length ? `${rows[rows.length - 1]} ${word}` : word;
    if (rows.length && textWidth(next) <= limit) rows[rows.length - 1] = next;
    else rows.push(word);
  }
  return { fontSize, lines: rows.length, rows, breaksWords: false };
}

/** 큰 크기부터 재어 보고 정해진 줄 수에 들어가는 첫 크기를 쓴다. */
export function fitTitle(
  title: string,
  sizes: readonly { fontSize: number; maxLines: number }[],
  width: number,
): TitleLayout {
  const layouts = sizes.map(({ fontSize }) =>
    layoutTitle(title, fontSize, width),
  );
  return (
    layouts.find((layout, i) => layout.lines <= sizes[i].maxLines) ??
    layouts[layouts.length - 1]
  );
}

/** 줄 수를 넘으면 마지막 줄을 말줄임표까지 칸 안에 들어오게 줄인다. */
export function clampRows(
  { rows, fontSize }: TitleLayout,
  maxLines: number,
  width: number,
): string[] {
  if (rows.length <= maxLines) return rows;
  let last = rows[maxLines - 1];
  while (last && textWidth(`${last}…`) > width / fontSize) {
    last = last.slice(0, -1).trimEnd();
  }
  return [...rows.slice(0, maxLines - 1), `${last}…`];
}
