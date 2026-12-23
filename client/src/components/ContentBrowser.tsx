"use client";

import { useSearchParams } from "next/navigation";
import {
  type ReactNode,
  Suspense,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { BasketLayout } from "@/components/BasketLayout";
import { PLACE_GRID_CLASS, PlaceSkeletons } from "@/components/BrowseSkeleton";
import { ContentFilter } from "@/components/ContentFilter";
import { PageHeading } from "@/components/PageHeading";
import { RegionSelect } from "@/components/RegionSelect";
import { FOCUS_CLASS } from "@/components/surfaceStyles";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import {
  type ContentQueryParams,
  useLoadMoreContents,
} from "@/hooks/useLoadMoreContents";
import {
  CONTENT_PAGE_SIZE,
  filterContentsByIds,
  sortContentsByCategory,
} from "@/lib/content";
import { toRegionOptions } from "@/lib/regions";
import { cn } from "@/lib/utils";
import {
  CATEGORY_LABELS,
  CONTENT_CATEGORIES,
  type Content,
  type ContentCategory,
  categoryCountFor,
} from "@/types/content";
import { REGION_LABELS, REGIONS, type Region } from "@/types/region";

interface ContentBrowserProps {
  initialContents: Content[];
  initialTotal: number;
  // .regions는 이 화면에서 탐색을 허용할 지역 집합(지역 선택의 목록)이기도 하다.
  // /explore는 항상 REGIONS 전체, /contents는 사용자가 조건 선택 단계에서
  // 고른 지역만 들어온다 — 여기서 REGIONS 전체로 되돌리면 안 된다.
  queryParams: ContentQueryParams;
  /** 화면 제목. 지역 하나만 보고 있으면 그 이름을, 아니면 null을 받는다. */
  title: (regionName: string | null) => string;
  description: string;
  /** 제목 오른쪽, 지역 선택 앞에 둘 버튼. */
  actions?: ReactNode;
  /** hasRegion은 여러 지역이 섞여 있어 카드에 지역 이름이 필요한지다. */
  renderCard: (content: Content, hasRegion: boolean) => ReactNode;
  /** 지도 핀을 눌렀을 때 갈 상세 주소. 카드의 링크와 같아야 한다. */
  detailHref: (contentId: string) => string;
  /** 바구니에서 일정을 만들러 갈 주소. 없으면 바구니 화면으로 보낸다. */
  generateHref?: string;
}

interface UrlFilter {
  region: string | null;
  categories: ContentCategory[];
  keyword: string;
  ids: string[];
}

const NO_FILTER: UrlFilter = {
  region: null,
  categories: [],
  keyword: "",
  ids: [],
};

function isSameFilter(a: UrlFilter, b: UrlFilter): boolean {
  return (
    a.region === b.region &&
    a.keyword === b.keyword &&
    a.categories.join() === b.categories.join() &&
    a.ids.join() === b.ids.join()
  );
}

const subscribeNothing = () => () => {};

function readUrlFilter(): UrlFilter {
  const params = new URLSearchParams(window.location.search);
  const rawCat = params.get("cat");
  const rawIds = params.get("ids");
  return {
    region: params.get("region"),
    categories: rawCat
      ? rawCat
          .split(",")
          .filter((c): c is ContentCategory =>
            CONTENT_CATEGORIES.includes(c as ContentCategory),
          )
      : [],
    keyword: params.get("q") ?? "",
    // 컬렉션(테마 묶음)이 넘겨준 콘텐츠 id 목록. 빈 값·공백은 버린다.
    ids: rawIds
      ? rawIds
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      : [],
  };
}

export function ContentBrowser({
  initialContents,
  initialTotal,
  queryParams,
  title,
  description,
  actions,
  renderCard,
  detailHref,
  generateHref,
}: ContentBrowserProps) {
  const allowedRegions = REGIONS.filter((r) => queryParams.regions.includes(r));

  function toAllowedRegion(region: string | null): Region | "ALL" {
    return allowedRegions.find((allowed) => allowed === region) ?? "ALL";
  }

  // 지역·카테고리·검색어를 URL 쿼리(?region=&cat=&q=)에 싣는다. 상세에
  // 들어갔다 "목록으로"로 돌아오면(뒤로가기) 필터가 그대로 살아나고, 새로고침·
  // 링크 공유도 된다.
  //
  // URL은 마운트할 때 읽어 초기 state를 만들고, 이후로는 state를 신뢰한다. 이
  // 컴포넌트에서 useSearchParams를 쓰면 Suspense 경계가 없을 때 이 클라이언트 트리
  // 전체가 프리렌더에서 빠지고(CSR 바일아웃), 로드 직후 첫 클릭이 유실되는 문제가
  // 생긴다. 바깥에서 주소가 바뀐 것만 아래 UrlListener가 따로 알려 준다.
  //
  // 서버가 만든 HTML에는 필터가 없으므로 하이드레이션에서는 똑같이 필터 없이 시작하고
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

  const [selectedRegion, setSelectedRegion] = useState<Region | "ALL">(() =>
    toAllowedRegion(initialFilter.region),
  );
  const [selectedCategories, setSelectedCategories] = useState<
    ContentCategory[]
  >(initialFilter.categories);
  const [keyword, setKeyword] = useState(initialFilter.keyword);
  // 컬렉션 링크(/explore?ids=…)로 들어온 콘텐츠 id 목록. 카테고리·검색어와
  // 같은 성격의 클라이언트 필터다.
  const [idFilter, setIdFilter] = useState<string[]>(initialFilter.ids);

  function applyFilter(filter: UrlFilter) {
    setSelectedRegion(toAllowedRegion(filter.region));
    setSelectedCategories(filter.categories);
    setKeyword(filter.keyword);
    setIdFilter(filter.ids);
  }
  const applyFirstFilter = useEffectEvent(applyFilter);

  // 필터 state → URL. router.replace 대신 history.replaceState를 쓰면 Next가
  // 서버 컴포넌트를 다시 부르지 않고(재fetch 없음) URL만 갱신한다. 히스토리
  // 엔트리도 안 쌓인다. 다른 페이지 조건(?regions=&startDate= 등)은
  // window.location.search를 베이스로 삼아 보존한다.
  //
  // syncedSearch는 state와 맞춰 둔 마지막 주소다. 여기서 바꾼 주소가 UrlListener로
  // 되돌아왔을 때 바깥에서 바뀐 것과 구분한다.
  const syncedSearch = useRef<string | null>(null);
  useEffect(() => {
    if (syncedSearch.current === null) {
      // 링크로 넘어온 첫 렌더에서는 주소가 아직 이전 화면의 것이다. 바뀐 주소는
      // 여기서야 읽을 수 있으므로, 다르게 시작했으면 주소에 맞춘다.
      syncedSearch.current = currentSearch();
      const filter = readUrlFilter();
      if (!isSameFilter(filter, initialFilter)) {
        applyFirstFilter(filter);
        return;
      }
    }

    const params = new URLSearchParams(window.location.search);
    if (selectedRegion === "ALL") params.delete("region");
    else params.set("region", selectedRegion);
    if (selectedCategories.length === 0) params.delete("cat");
    else params.set("cat", selectedCategories.join(","));
    const kw = keyword.trim();
    if (kw === "") params.delete("q");
    else params.set("q", kw);
    if (idFilter.length === 0) params.delete("ids");
    else params.set("ids", idFilter.join(","));

    const next = params.toString();
    syncedSearch.current = next;
    if (next === currentSearch()) return;
    window.history.replaceState(
      null,
      "",
      next ? `?${next}` : window.location.pathname,
    );
  }, [selectedRegion, selectedCategories, keyword, idFilter, initialFilter]);

  // 이 화면에 머문 채 주소만 바뀐 경우(푸터의 지역 링크, 뒤로 가기) 필터를 맞춘다.
  function handleUrlChange() {
    const search = currentSearch();
    if (syncedSearch.current === null || search === syncedSearch.current) {
      return;
    }
    syncedSearch.current = search;
    applyFilter(readUrlFilter());
  }

  const isInitial = selectedRegion === "ALL";
  const effectiveRegions = isInitial ? allowedRegions : [selectedRegion];
  const onlyRegion = effectiveRegions.length === 1 ? effectiveRegions[0] : null;
  const hasRegion = onlyRegion === null;
  const effectiveParams: ContentQueryParams = {
    ...queryParams,
    regions: effectiveRegions,
  };
  // getContents가 size를 지역별로 쪼개 fan-out 하므로, 여러 지역을 동시에
  // (전체) 조회해도 한 페이지 합계가 CONTENT_PAGE_SIZE(20)로 유지된다.
  const {
    contents: loadedContents,
    total,
    hasMore,
    isLoading,
    isLoadingMore,
    errorMessage,
    loadMore,
  } = useLoadMoreContents({
    queryKey: ["contents", effectiveParams, CONTENT_PAGE_SIZE],
    queryParams: effectiveParams,
    initialContents: isInitial ? initialContents : undefined,
    initialTotal: isInitial ? initialTotal : undefined,
    pageSize: CONTENT_PAGE_SIZE,
  });

  const q = keyword.trim().toLowerCase();
  const hasClientFilter =
    selectedCategories.length > 0 || q !== "" || idFilter.length > 0;
  const matched = loadedContents.filter((c) => {
    const matchCategory =
      selectedCategories.length === 0 ||
      (c.category !== undefined && selectedCategories.includes(c.category));
    const matchKeyword =
      q === "" ||
      c.name.toLowerCase().includes(q) ||
      c.address.toLowerCase().includes(q);
    const matchIds = idFilter.length === 0 || idFilter.includes(c.id);
    return matchCategory && matchKeyword && matchIds;
  });
  // id 필터(컬렉션)가 걸리면 그 id 목록 순서를 그대로 따른다. 아니면 카테고리를
  // 여러 개 동시에 선택했을 때만(예: 음식+관광지+문화) 로드 순서 대신
  // CONTENT_CATEGORIES 선언 순서로 묶어서 보여준다.
  const filtered =
    idFilter.length > 0
      ? filterContentsByIds(matched, idFilter)
      : selectedCategories.length > 1
        ? sortContentsByCategory(matched)
        : matched;

  // 카테고리/검색어는 여전히 클라이언트 필터라(백엔드에 category 파라미터가
  // 없음), 서버 페이지 하나에 여러 카테고리가 섞여 온다. 필터가 걸린 채로
  // "더보기"를 누르면 한 번에 얼마가 늘지 예측할 수 없고, 계속 누르다 보면
  // 결국 전체 데이터가 다 로드돼 필터를 건 의미가 없어진다.
  // 그래서 필터가 걸리면 남은 서버 페이지를 조용히 백그라운드로 끝까지
  // 받아두고(전체가 최대 수백 개 수준이라 비용이 작다), 화면 노출은 아래
  // visibleCount로 filtered 배열을 client-side로 끊어 보여준다 — "더보기"를
  // 눌러도 네트워크 없이 그 카테고리 개수만큼만 정확히 늘고, 이미 보여준
  // 항목이 다시 나오는(중복) 일도 없다.
  useEffect(() => {
    if (!hasClientFilter) return;
    if (!hasMore) return;
    if (isLoadingMore) return;
    if (errorMessage) return;
    loadMore();
  }, [hasClientFilter, hasMore, isLoadingMore, errorMessage, loadMore]);

  // 필터가 걸려있을 때 화면에 몇 개까지 펼쳐 보여줄지. 지역/카테고리/검색어
  // 조합이 바뀌면 처음(한 페이지 분량)으로 되돌아간다. 이펙트 본문은 이
  // 값들을 읽지 않고 리셋 트리거로만 쓰므로 exhaustive-deps 경고를 끈다.
  const [visibleCount, setVisibleCount] = useState(CONTENT_PAGE_SIZE);
  // biome-ignore lint/correctness/useExhaustiveDependencies: 값을 읽지 않고 변경 트리거로만 사용
  useEffect(() => {
    setVisibleCount(CONTENT_PAGE_SIZE);
  }, [selectedRegion, selectedCategories, keyword, idFilter]);

  const backgroundLoading = hasClientFilter && hasMore;
  const visibleFiltered = hasClientFilter
    ? filtered.slice(0, visibleCount)
    : filtered;

  // 카테고리만 걸렸을 때(검색어 없음)는 백엔드에 category 파라미터가 없어
  // "이 카테고리 전체 N개"를 실시간으로 셀 수 없다. 대신 지역×카테고리 정적
  // 실측치(categoryCountFor)를 총계로 쓰고, 화면에 펼쳐 보여준 수를 함께 보여준다.
  const categoryTotal =
    selectedCategories.length > 0 && q === ""
      ? categoryCountFor(selectedCategories, effectiveRegions)
      : null;

  function resetFilters() {
    setSelectedRegion("ALL");
    setSelectedCategories([]);
    setKeyword("");
    setIdFilter([]);
  }

  return (
    <div className="flex flex-col gap-7 md:gap-9">
      <Suspense fallback={null}>
        <UrlListener onChange={handleUrlChange} />
      </Suspense>
      <PageHeading
        title={title(onlyRegion && REGION_LABELS[onlyRegion])}
        description={description}
      >
        {actions}
        {allowedRegions.length > 1 && (
          <RegionSelect
            options={toRegionOptions(allowedRegions)}
            value={isInitial ? null : selectedRegion}
            onChange={(id) => setSelectedRegion(toAllowedRegion(id))}
          />
        )}
      </PageHeading>

      <BasketLayout
        generateHref={generateHref}
        places={visibleFiltered}
        detailHref={detailHref}
      >
        <div className="flex flex-col gap-4">
          <ContentFilter
            selectedCategories={selectedCategories}
            keyword={keyword}
            onCategoryChange={setSelectedCategories}
            onKeywordChange={setKeyword}
          />

          <ResultHeader
            total={total}
            loadedCount={loadedContents.length}
            filteredCount={filtered.length}
            shownCount={visibleFiltered.length}
            categoryTotal={categoryTotal}
            hasClientFilter={hasClientFilter}
            selectedRegion={selectedRegion}
            selectedCategories={selectedCategories}
            keyword={keyword}
            idFilterCount={idFilter.length}
            onClearRegion={() => setSelectedRegion("ALL")}
            onClearCategory={(c) =>
              setSelectedCategories(selectedCategories.filter((x) => x !== c))
            }
            onClearKeyword={() => setKeyword("")}
            onClearIdFilter={() => setIdFilter([])}
            onResetAll={resetFilters}
          />

          <h2 className="sr-only">장소 목록</h2>
          {isLoading ? (
            <div className={PLACE_GRID_CLASS}>
              <PlaceSkeletons count={6} />
            </div>
          ) : visibleFiltered.length === 0 ? (
            backgroundLoading && !errorMessage ? (
              // 아직 남은 페이지를 다 안 뒤져봤으니 "없다"고 단정하지 않는다.
              <div className={PLACE_GRID_CLASS}>
                <PlaceSkeletons count={3} />
              </div>
            ) : (
              !errorMessage && <EmptyNote isFiltered={hasClientFilter} />
            )
          ) : (
            <div className={PLACE_GRID_CLASS}>
              {visibleFiltered.map((c) => renderCard(c, hasRegion))}
              {!hasClientFilter && isLoadingMore && (
                <PlaceSkeletons count={3} />
              )}
            </div>
          )}

          {errorMessage && (
            <p
              role="alert"
              className="py-2 text-center text-sm text-destructive"
            >
              {errorMessage}
            </p>
          )}

          {hasClientFilter ? (
            <FilteredMoreZone
              visibleCount={visibleFiltered.length}
              filteredTotal={filtered.length}
              backgroundLoading={backgroundLoading && !errorMessage}
              onReveal={() => setVisibleCount((v) => v + CONTENT_PAGE_SIZE)}
            />
          ) : (
            <MoreZone
              loadedCount={loadedContents.length}
              total={total}
              hasMore={hasMore}
              isLoadingMore={isLoadingMore}
              onLoadMore={loadMore}
            />
          )}
        </div>
      </BasketLayout>
    </div>
  );
}

function currentSearch(): string {
  return new URLSearchParams(window.location.search).toString();
}

// 주소가 바뀐 것만 알린다. useSearchParams 때문에 프리렌더에서 빠지는 범위를 아무것도
// 그리지 않는 이 컴포넌트로 가둔다.
function UrlListener({ onChange }: { onChange: () => void }) {
  const search = useSearchParams().toString();
  const handleChange = useEffectEvent(onChange);

  // biome-ignore lint/correctness/useExhaustiveDependencies: 값을 읽지 않고 변경 트리거로만 사용
  useEffect(() => {
    handleChange();
  }, [search]);

  return null;
}

function EmptyNote({ isFiltered }: { isFiltered: boolean }) {
  return (
    <div className="rounded-xl border border-dashed border-border px-6 py-12 text-center">
      <p className="text-base leading-6 font-medium">
        {isFiltered ? "조건에 맞는 곳이 없어요" : "아직 보여 드릴 곳이 없어요"}
      </p>
      <p className="mt-1 text-sm leading-5 text-muted-foreground">
        종류를 바꾸거나 다른 지역을 골라 보세요.
      </p>
    </div>
  );
}

function ResultHeader({
  total,
  loadedCount,
  filteredCount,
  shownCount,
  categoryTotal,
  hasClientFilter,
  selectedRegion,
  selectedCategories,
  keyword,
  idFilterCount,
  onClearRegion,
  onClearCategory,
  onClearKeyword,
  onClearIdFilter,
  onResetAll,
}: {
  total: number;
  loadedCount: number;
  filteredCount: number;
  shownCount: number;
  categoryTotal: number | null;
  hasClientFilter: boolean;
  selectedRegion: Region | "ALL";
  selectedCategories: ContentCategory[];
  keyword: string;
  idFilterCount: number;
  onClearRegion: () => void;
  onClearCategory: (category: ContentCategory) => void;
  onClearKeyword: () => void;
  onClearIdFilter: () => void;
  onResetAll: () => void;
}) {
  const hasAnyFilter =
    selectedRegion !== "ALL" ||
    selectedCategories.length > 0 ||
    keyword.trim() !== "" ||
    idFilterCount > 0;

  const summary =
    idFilterCount > 0
      ? `선택한 ${idFilterCount}곳 중 ${shownCount}개 표시 중`
      : categoryTotal !== null
        ? `${selectedCategories.map((c) => CATEGORY_LABELS[c]).join("·")} ${categoryTotal}개 중 ${shownCount}개 표시 중`
        : hasClientFilter
          ? `불러온 ${loadedCount}개 중 ${filteredCount}개`
          : `${total}개 결과`;

  return (
    <div className="flex min-h-7 flex-wrap items-center gap-2">
      <p role="status" className="mr-1 text-sm text-muted-foreground">
        {summary}
      </p>

      {selectedRegion !== "ALL" && (
        <FilterPill
          label={REGION_LABELS[selectedRegion]}
          onClear={onClearRegion}
        />
      )}
      {selectedCategories.map((c) => (
        <FilterPill
          key={c}
          label={CATEGORY_LABELS[c]}
          onClear={() => onClearCategory(c)}
        />
      ))}
      {keyword.trim() && (
        <FilterPill label={`"${keyword.trim()}"`} onClear={onClearKeyword} />
      )}
      {idFilterCount > 0 && (
        <FilterPill label="테마 선택" onClear={onClearIdFilter} />
      )}
      {hasAnyFilter && (
        <button
          type="button"
          onClick={onResetAll}
          className={cn(
            FOCUS_CLASS,
            "h-7 rounded-md px-1.5 text-[13px] text-muted-foreground underline underline-offset-4 hover:text-foreground max-md:h-11 pointer-coarse:h-11",
          )}
        >
          초기화
        </button>
      )}
    </div>
  );
}

function FilterPill({
  label,
  onClear,
}: {
  label: string;
  onClear: () => void;
}) {
  return (
    <span className="inline-flex h-7 items-center rounded-full bg-muted pl-3 text-[13px] font-medium max-md:h-11 pointer-coarse:h-11">
      {label}
      <button
        type="button"
        aria-label={`${label} 해제`}
        onClick={onClear}
        className={cn(
          FOCUS_CLASS,
          "flex h-full w-7 items-center justify-center rounded-full text-muted-foreground hover:text-foreground focus-visible:-outline-offset-2 max-md:w-11 pointer-coarse:w-11",
        )}
      >
        <Icon name="close" size={12} />
      </button>
    </span>
  );
}

function MoreZone({
  loadedCount,
  total,
  hasMore,
  isLoadingMore,
  onLoadMore,
}: {
  loadedCount: number;
  total: number;
  hasMore: boolean;
  isLoadingMore: boolean;
  onLoadMore: () => void;
}) {
  if (!hasMore) {
    return total > 0 ? (
      <p className="py-6 text-center text-sm text-muted-foreground">
        {total}개를 모두 확인했어요
      </p>
    ) : null;
  }

  const nextCount = Math.min(CONTENT_PAGE_SIZE, total - loadedCount);

  return (
    <MoreButton
      label={isLoadingMore ? "불러오는 중" : `${nextCount}개 더보기`}
      disabled={isLoadingMore}
      onClick={onLoadMore}
      count={loadedCount}
      total={total}
    />
  );
}

// 카테고리/검색어 필터가 걸려있을 때의 더보기 — 서버가 아니라 이미 불러온
// filtered 배열을 client-side로 끊어 보여준다. 라벨/진행바가 그 필터의
// 실제 개수(filteredTotal) 기준이라 여러 카테고리가 섞여 늘어나는 일이 없다.
function FilteredMoreZone({
  visibleCount,
  filteredTotal,
  backgroundLoading,
  onReveal,
}: {
  visibleCount: number;
  filteredTotal: number;
  backgroundLoading: boolean;
  onReveal: () => void;
}) {
  const hasUnrevealed = visibleCount < filteredTotal;

  if (hasUnrevealed) {
    const nextCount = Math.min(CONTENT_PAGE_SIZE, filteredTotal - visibleCount);

    return (
      <MoreButton
        label={`${nextCount}개 더보기`}
        onClick={onReveal}
        count={visibleCount}
        total={filteredTotal}
      />
    );
  }

  if (backgroundLoading) {
    return (
      <p className="py-6 text-center text-sm text-muted-foreground">
        더 있는지 확인하고 있어요
      </p>
    );
  }

  if (filteredTotal > 0) {
    return (
      <p className="py-6 text-center text-sm text-muted-foreground">
        {filteredTotal}개를 모두 확인했어요
      </p>
    );
  }

  return null;
}

function MoreButton({
  label,
  disabled = false,
  onClick,
  count,
  total,
}: {
  label: string;
  disabled?: boolean;
  onClick: () => void;
  count: number;
  total: number;
}) {
  return (
    <div className="flex flex-col items-center gap-2 py-6">
      <Button variant="outline" onClick={onClick} disabled={disabled}>
        {label}
      </Button>
      <span className="text-[13px] text-muted-foreground tabular-nums">
        {count} / {total}
      </span>
    </div>
  );
}
