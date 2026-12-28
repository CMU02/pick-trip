import { REGIONS } from "@/types/region";

const FILTER_KEYS = ["region", "cat", "q", "ids"] as const;

/**
 * 탐색으로 합쳐진 옛 목록 주소의 조건을 탐색 주소로 옮긴다. 탐색은 지역을 하나만 고르므로
 * 여러 곳을 고른 옛 조건(regions)은 버린다.
 */
export function toExploreHref(
  params: Record<string, string | string[] | undefined>,
): string {
  const firstOf = (key: string) => {
    const value = params[key];
    return Array.isArray(value) ? value[0] : value;
  };

  const next = new URLSearchParams();
  for (const key of FILTER_KEYS) {
    const value = firstOf(key);
    if (value) next.set(key, value);
  }
  const onlyRegion = REGIONS.find((region) => region === firstOf("regions"));
  if (!next.has("region") && onlyRegion) next.set("region", onlyRegion);

  const search = next.toString();
  return search ? `/explore?${search}` : "/explore";
}
