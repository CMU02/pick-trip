import { CONTENT_PAGE_SIZE, getContentFetchErrorMessage } from "@/lib/content";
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
