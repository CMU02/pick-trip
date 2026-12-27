import { retryDuringBuild } from "@/lib/staticBuild";
import {
  koreanDate,
  pickWeekContents,
  weekPage,
  weekRegion,
} from "@/lib/weekPicks";
import { getContents } from "@/services/contentService";
import type { Content } from "@/types/content";
import { REGION_LABELS } from "@/types/region";
import { FilmStrip } from "./FilmStrip";

// 이번 주 지역의 장소를 사진 띠로 보여 준다. 목록을 못 받으면 이 섹션만 빠지고
// 랜딩의 나머지는 그대로 보인다.
export async function WeekFilm() {
  const now = new Date();
  const region = weekRegion(now);

  let picks: Content[] = [];
  try {
    const { contents } = await retryDuringBuild(() =>
      getContents({
        regions: [region],
        startDate: koreanDate(now),
        nights: 0,
        page: weekPage(now),
      }),
    );
    picks = pickWeekContents(contents);
  } catch {
    return null;
  }
  if (picks.length === 0) return null;

  return <FilmStrip regionName={REGION_LABELS[region]} contents={picks} />;
}
