import { unstable_cache } from "next/cache";

import { canBuildWithoutContents, retryDuringBuild } from "@/lib/staticBuild";
import { koreanDate } from "@/lib/weekPicks";
import { getContents } from "@/services/contentService";
import type { Content } from "@/types/content";
import type { Region } from "@/types/region";

// 서버가 한 번에 주는 최대 개수. 넘기면 20개로 되돌아간다.
const FETCH_SIZE = 40;

async function fetchRegionContents(region: Region): Promise<Content[]> {
  const fetchPage = (page: number) =>
    getContents({
      regions: [region],
      startDate: koreanDate(new Date()),
      nights: 0,
      page,
      size: FETCH_SIZE,
    });

  const first = await fetchPage(0);
  const rest = await Promise.all(
    Array.from(
      { length: Math.max(0, Math.ceil(first.total / FETCH_SIZE) - 1) },
      (_, i) => fetchPage(i + 1),
    ),
  );

  // 받는 사이 목록이 바뀌면 같은 콘텐츠가 두 장에 걸쳐 올 수 있다.
  // 소개 글과 방문자 수는 여기서 쓰지 않는다. 저장할 수 있는 크기(2MB)를 넘지 않게 뺀다.
  const byId = new Map(
    [first, ...rest]
      .flatMap(({ contents }) => contents)
      .map(({ summary, visitorStats, ...content }) => [content.id, content]),
  );
  return [...byId.values()];
}

/**
 * 한 지역의 모든 콘텐츠. 지역 소개 페이지, 상세의 다른 콘텐츠 링크, 사이트맵이 함께
 * 쓴다. 목록 조회는 매번 관광공사 API를 부르고 콘텐츠는 일주일에 한 번 바뀌므로 6시간
 * 동안 저장해 둔다. 실패하면 던진다.
 */
export const getRegionContents = unstable_cache(
  fetchRegionContents,
  ["region-contents"],
  { revalidate: 6 * 60 * 60 },
);

/**
 * 미리 만들어 두는 화면용. 다시 만들다 실패하면 던져서 Next가 앞서 만든 것을 계속
 * 내주게 한다. 빌드 중에는 다시 시도하고, 그래도 못 받으면 운영 배포가 아닐 때만 null을 준다.
 */
export async function getStaticRegionContents(
  region: Region,
): Promise<Content[] | null> {
  try {
    return await retryDuringBuild(() => getRegionContents(region));
  } catch (err) {
    if (canBuildWithoutContents()) return null;
    throw err;
  }
}
