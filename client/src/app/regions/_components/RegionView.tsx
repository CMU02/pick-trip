import Link from "next/link";

import { PLACE_GRID_CLASS } from "@/components/BrowseSkeleton";
import { JsonLd } from "@/components/JsonLd";
import { PAGE_CLASS, PageHeading } from "@/components/PageHeading";
import { RecommendedCard } from "@/components/RecommendedCard";
import { Button } from "@/components/ui/button";
import { groupContentsByCategory } from "@/lib/content";
import { buildBreadcrumbJsonLd } from "@/lib/jsonLd";
import { regionPageCount, regionPath } from "@/lib/regionPages";
import { cn } from "@/lib/utils";
import { REGION_AREAS, REGION_LABELS, REGIONS } from "@/types/region";

import { REGION_INTROS } from "../_lib/regionIntros";
import {
  pageContents,
  type RegionPage,
  regionPageTitle,
} from "../_lib/regionPage";
import { Breadcrumb } from "./Breadcrumb";
import { OtherRegions } from "./OtherRegions";
import { PageLinks } from "./PageLinks";

// 첫 장과 다음 장이 함께 쓰는 화면. 검색 로봇이 스크립트 없이도 모든 링크를 따라갈
// 수 있게 서버에서 다 그린다.
export function RegionView({ region, page, contents }: RegionPage) {
  const name = REGION_LABELS[region];
  const crumbs = [
    { name: "홈", path: "/" },
    { name, path: regionPath(region) },
    ...(page > 1
      ? [{ name: `${page}쪽`, path: regionPath(region, page) }]
      : []),
  ];

  return (
    <main className={PAGE_CLASS}>
      <JsonLd data={buildBreadcrumbJsonLd(crumbs)} />
      <Breadcrumb crumbs={crumbs} />

      <PageHeading
        title={regionPageTitle(region, page)}
        description={
          contents && contents.length > 0
            ? `둘러볼 곳이 모두 ${contents.length}곳 있어요.`
            : undefined
        }
      >
        <Button asChild variant="outline">
          <Link href={`/explore?region=${region}`}>지도로 보기</Link>
        </Button>
      </PageHeading>

      {page === 1 && (
        <div className="mt-6 flex max-w-[720px] flex-col gap-3 text-[15px] leading-7">
          {REGION_INTROS[region].paragraphs.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
        </div>
      )}

      {contents && contents.length > 0 && (
        <dl className="mt-8 flex flex-wrap gap-x-8 gap-y-3 border-y border-border py-4">
          {groupContentsByCategory(contents).map((group) => (
            <div key={group.key}>
              <dt className="text-[13px] leading-5 text-muted-foreground">
                {group.label}
              </dt>
              <dd className="text-lg leading-6 font-semibold tabular-nums">
                {group.items.length}
              </dd>
            </div>
          ))}
        </dl>
      )}

      <section aria-labelledby="region-contents-title" className="mt-8">
        <h2
          id="region-contents-title"
          className="text-lg leading-7 font-semibold"
        >
          {name}에서 둘러볼 곳
        </h2>
        {contents && contents.length > 0 ? (
          <>
            <div className="@container mt-4">
              <div className={cn(PLACE_GRID_CLASS, "@min-[860px]:grid-cols-4")}>
                {pageContents(contents, page).map((content) => (
                  <RecommendedCard
                    key={content.id}
                    content={content}
                    detailHref={`/contents/${content.id}`}
                    hasRegion={false}
                    hasFavorite={false}
                  />
                ))}
              </div>
            </div>
            <PageLinks
              region={region}
              page={page}
              pageCount={regionPageCount(contents.length)}
            />
          </>
        ) : (
          <p
            role={contents ? undefined : "alert"}
            className="py-12 text-center text-sm text-muted-foreground"
          >
            {contents
              ? "아직 소개할 곳이 없어요."
              : "목록을 불러오지 못했어요. 잠시 뒤에 다시 열어 주세요."}
          </p>
        )}
      </section>

      <OtherRegions
        regions={REGIONS.filter((other) => other !== region).map((other) => ({
          name: REGION_LABELS[other],
          area: REGION_AREAS[other],
          path: regionPath(other),
        }))}
      />
    </main>
  );
}
