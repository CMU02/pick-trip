import type { ContentDetail } from "@/types/content";

type EventPeriod = NonNullable<ContentDetail["eventPeriod"]>;

function toParts(date: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) return null;
  return {
    year: `${match[1]}년`,
    day: `${Number(match[2])}월 ${Number(match[3])}일`,
  };
}

/** "2027년 4월 3일 ~ 4월 5일". 읽을 수 없는 기간이면 null. */
export function formatEventPeriod({ start, end }: EventPeriod): string | null {
  const from = toParts(start);
  const to = toParts(end);
  if (!from || !to || end < start) return null;
  const first = `${from.year} ${from.day}`;
  if (start === end) return first;
  return `${first} ~ ${from.year === to.year ? "" : `${to.year} `}${to.day}`;
}
