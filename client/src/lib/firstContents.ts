import { CONTENT_PAGE_SIZE, getContentFetchErrorMessage } from "@/lib/content";
import { canBuildWithoutContents, retryDuringBuild } from "@/lib/staticBuild";
import { type GetContentsParams, getContents } from "@/services/contentService";
import type { Content } from "@/types/content";

interface FirstContents {
  contents: Content[];
  total: number;
  /** 불러오지 못했을 때 화면에 보여줄 안내 문구. */
  error: string | null;
}

// 콘텐츠 목록 화면이 서버에서 그릴 첫 묶음. getContents가 size를 지역별로 쪼개
// fan-out 하므로 정확히 CONTENT_PAGE_SIZE(20)개가 온다(3지역이면 7+7+6).
export async function getFirstContents(
  params: Omit<GetContentsParams, "page" | "size">,
): Promise<FirstContents> {
  try {
    const { contents, total } = await getContents({
      ...params,
      size: CONTENT_PAGE_SIZE,
    });
    return { contents, total, error: null };
  } catch (err) {
    return { contents: [], total: 0, error: getContentFetchErrorMessage(err) };
  }
}

/**
 * 미리 만들어 두고 한 시간마다 다시 만드는 화면용. 다시 만들다 실패하면 던져서, 안내
 * 문구가 한 시간 동안 굳지 않고 Next가 앞서 만든 화면을 계속 내주게 한다. 빌드 중에는
 * 다시 시도하고, 그래도 못 받으면 운영 배포가 아닐 때만 안내 문구로 만들어 둔다.
 */
export async function getStaticFirstContents(
  params: Omit<GetContentsParams, "page" | "size">,
): Promise<FirstContents> {
  try {
    return await retryDuringBuild(async () => {
      const result = await getFirstContents(params);
      if (result.error) throw new Error(result.error);
      return result;
    });
  } catch (err) {
    if (!canBuildWithoutContents()) throw err;
    return { contents: [], total: 0, error: (err as Error).message };
  }
}
