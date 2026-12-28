import type { ContentDetail } from "@/types/content";

/** 대표 사진부터 차례대로. 서버가 같은 사진을 http와 https로 섞어 주어도 한 번만 담는다. */
export function placePhotos({
  imageUrl,
  imageUrls,
}: Pick<ContentDetail, "imageUrl" | "imageUrls">): string[] {
  const seen = new Set<string>();
  return [imageUrl, ...imageUrls].flatMap((raw) => {
    const url = raw?.trim();
    const key = url?.replace(/^https?:/, "");
    if (!url || !key || seen.has(key)) return [];
    seen.add(key);
    return [url];
  });
}
