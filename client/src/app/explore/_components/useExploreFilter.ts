"use client";

import { useSearchParams } from "next/navigation";
import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { CONTENT_CATEGORIES, type ContentCategory } from "@/types/content";
import { REGIONS, type Region } from "@/types/region";

export interface ExploreFilter {
  // null이면 모든 지역.
  region: Region | null;
  categories: ContentCategory[];
  keyword: string;
  // 모아보기의 테마가 넘겨준 콘텐츠 id. 비어 있지 않으면 이 순서대로 그곳들만 보인다.
  ids: string[];
}

const NO_FILTER: ExploreFilter = {
  region: null,
  categories: [],
  keyword: "",
  ids: [],
};

// 글자마다 지도를 옮기지 않게 입력이 멈추기를 기다리는 시간.
const KEYWORD_SETTLE_MS = 400;

function readUrlFilter(): ExploreFilter {
  const params = new URLSearchParams(window.location.search);
  const listOf = (key: string) =>
    (params.get(key) ?? "")
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean);
  return {
    region: REGIONS.find((region) => region === params.get("region")) ?? null,
    categories: listOf("cat").filter((value): value is ContentCategory =>
      CONTENT_CATEGORIES.includes(value as ContentCategory),
    ),
    keyword: params.get("q") ?? "",
    ids: listOf("ids"),
  };
}

function isSameFilter(a: ExploreFilter, b: ExploreFilter): boolean {
  return (
    a.region === b.region &&
    a.keyword.trim() === b.keyword.trim() &&
    a.categories.join() === b.categories.join() &&
    a.ids.join() === b.ids.join()
  );
}

/**
 * 주소와 조건이 같은지. 링크로 넘어온 첫 렌더에서는 조건이 앞 화면의 주소를 따르므로,
 * 바로 고쳐질 조건으로 지도를 옮기지 않으려고 본다.
 */
export function isFilterInUrl(filter: ExploreFilter): boolean {
  return isSameFilter(readUrlFilter(), filter);
}

function currentSearch(): string {
  return new URLSearchParams(window.location.search).toString();
}

const subscribeNothing = () => () => {};

/**
 * 탐색의 조건. 지역·종류·검색어·테마를 주소(?region=&cat=&q=&ids=)에 실어, 상세에
 * 다녀오거나 새로고침하거나 링크를 공유해도 그대로 살아난다.
 *
 * 주소는 마운트할 때 읽어 첫 상태를 만들고, 이후로는 상태를 신뢰한다. 이 훅에서
 * useSearchParams를 쓰면 화면 전체가 프리렌더에서 빠지고 로드 직후 첫 클릭이 유실된다.
 * 바깥에서 주소가 바뀐 것만 UrlListener가 따로 알려 준다.
 */
export function useExploreFilter() {
  // 서버가 만든 HTML에는 조건이 없으므로 하이드레이션에서는 똑같이 조건 없이 시작하고
  // 바로 다음에 주소를 읽는다. 앱 안에서 넘어올 때는 첫 렌더부터 읽어야 뒤로 가기에서
  // 스크롤 위치가 살아난다.
  const isClient = useSyncExternalStore(
    subscribeNothing,
    () => true,
    () => false,
  );
  const [initialFilter] = useState(() =>
    isClient ? readUrlFilter() : NO_FILTER,
  );
  const [filter, setFilter] = useState(initialFilter);
  const { region, categories, keyword, ids } = filter;
  const [settledKeyword, setSettledKeyword] = useState(initialFilter.keyword);

  // 글자를 치는 중이 아니면 검색어도 바로 정해진 것이다.
  function apply(next: ExploreFilter) {
    setFilter(next);
    setSettledKeyword(next.keyword);
  }
  const applyFirst = useEffectEvent(apply);

  // 상태 → 주소. router.replace 대신 history.replaceState를 쓰면 Next가 서버 컴포넌트를
  // 다시 부르지 않고 주소만 갱신한다. 히스토리도 쌓이지 않는다. 다른 쿼리는 그대로 둔다.
  //
  // syncedSearch는 상태와 맞춰 둔 마지막 주소다. 여기서 바꾼 주소가 UrlListener로
  // 되돌아왔을 때 바깥에서 바뀐 것과 구분한다.
  const syncedSearch = useRef<string | null>(null);
  useEffect(() => {
    if (syncedSearch.current === null) {
      // 링크로 넘어온 첫 렌더에서는 주소가 아직 이전 화면의 것이다. 바뀐 주소는
      // 여기서야 읽을 수 있으므로, 다르게 시작했으면 주소에 맞춘다.
      syncedSearch.current = currentSearch();
      const urlFilter = readUrlFilter();
      if (!isSameFilter(urlFilter, initialFilter)) {
        applyFirst(urlFilter);
        return;
      }
    }

    const params = new URLSearchParams(window.location.search);
    const values = {
      region: region ?? "",
      cat: categories.join(","),
      q: keyword.trim(),
      ids: ids.join(","),
    };
    for (const [key, value] of Object.entries(values)) {
      if (value) params.set(key, value);
      else params.delete(key);
    }

    const next = params.toString();
    syncedSearch.current = next;
    if (next === currentSearch()) return;
    window.history.replaceState(
      null,
      "",
      next ? `?${next}` : window.location.pathname,
    );
  }, [region, categories, keyword, ids, initialFilter]);

  useEffect(() => {
    if (keyword === settledKeyword) return;
    const timer = setTimeout(
      () => setSettledKeyword(keyword),
      KEYWORD_SETTLE_MS,
    );
    return () => clearTimeout(timer);
  }, [keyword, settledKeyword]);

  // 이 화면에 머문 채 주소만 바뀐 경우(푸터의 지역 링크, 뒤로 가기) 조건을 맞춘다.
  function handleUrlChange() {
    const search = currentSearch();
    if (syncedSearch.current === null || search === syncedSearch.current) {
      return;
    }
    syncedSearch.current = search;
    apply(readUrlFilter());
  }

  return {
    filter,
    isKeywordSettled: keyword.trim() === settledKeyword.trim(),
    setRegion: (next: Region | null) => setFilter({ ...filter, region: next }),
    setCategories: (next: ContentCategory[]) =>
      setFilter({ ...filter, categories: next }),
    setKeyword: (next: string) => setFilter({ ...filter, keyword: next }),
    clearIds: () => setFilter({ ...filter, ids: [] }),
    /** 지역만 남기고 모두 푼다. */
    clear: () => apply({ ...NO_FILTER, region }),
    handleUrlChange,
  };
}

// 주소가 바뀐 것만 알린다. useSearchParams 때문에 프리렌더에서 빠지는 범위를 아무것도
// 그리지 않는 이 컴포넌트로 가둔다. Suspense로 감싼다.
export function UrlListener({ onChange }: { onChange: () => void }): null {
  const search = useSearchParams().toString();
  const handleChange = useEffectEvent(onChange);

  // biome-ignore lint/correctness/useExhaustiveDependencies: 값을 읽지 않고 변경 트리거로만 사용
  useEffect(() => {
    handleChange();
  }, [search]);

  return null;
}
