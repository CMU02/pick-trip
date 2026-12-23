"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { PageHeading } from "@/components/PageHeading";
import { RegionSelect } from "@/components/RegionSelect";
import {
  CARD_CLASS,
  CARD_HEAD_CLASS,
  SMALL_BUTTON_CLASS,
} from "@/components/surfaceStyles";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { useBasket } from "@/hooks/useBasket";
import { toRegionOptions } from "@/lib/regions";
import { cn } from "@/lib/utils";
import type { BasketItem } from "@/types/basket";
import {
  ALL_REGIONS_QUERY,
  REGION_LABELS,
  REGIONS,
  type Region,
} from "@/types/region";

import { BasketRow } from "./BasketRow";

// 바구니에서 다음으로 가면 여행 조건(날짜·기간) 입력을 거쳐야 한다.
// 지역은 담아둔 콘텐츠에서 추려 넘기고, 비었으면 전체로 둔다.
function conditionsHref(regionsInBasket: Region[]) {
  const regions =
    regionsInBasket.length > 0 ? regionsInBasket.join(",") : ALL_REGIONS_QUERY;
  return `/select/conditions?regions=${regions}`;
}

function formatMinutes(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours > 0 ? `${hours}시간` : "", rest > 0 ? `${rest}분` : ""]
    .filter(Boolean)
    .join(" ");
}

// 시간을 정하지 않은 곳은 합계에 넣을 수 없어 따로 센다.
function staySummary(items: BasketItem[]) {
  const total = items.reduce(
    (sum, item) => sum + (item.desiredStayMinutes ?? 0),
    0,
  );
  const unset = items.filter((item) => !item.desiredStayMinutes).length;
  if (total === 0) return "AI가 정함";
  return unset > 0
    ? `${formatMinutes(total)}, ${unset}곳은 AI가 정함`
    : formatMinutes(total);
}

// 저장소를 읽기 전에 그리면 빈 안내가 잠깐 비친다.
function Placeholder() {
  return (
    <div className="flex flex-col gap-8">
      <PageHeading title="여행 바구니" />
      <p role="status" className="sr-only">
        바구니를 불러오는 중이에요
      </p>
      <div
        aria-hidden="true"
        className="h-64 animate-pulse rounded-xl bg-muted motion-reduce:animate-none"
      />
    </div>
  );
}

function EmptyBasket() {
  return (
    <div className="flex flex-col gap-8">
      <PageHeading
        title="여행 바구니"
        description="가고 싶은 곳을 담으면 일정으로 만들어 드려요."
      />
      <div
        className={cn(
          CARD_CLASS,
          "flex flex-col items-center gap-2 px-5 py-16 text-center break-keep",
        )}
      >
        <p className="text-base leading-6 font-semibold">
          아직 담은 곳이 없어요
        </p>
        <p className="text-sm text-muted-foreground">
          탐색에서 바로 담거나, 여행 조건부터 정할 수 있어요.
        </p>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <Button asChild>
            <Link href="/explore">탐색에서 담기</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href={`/select/conditions?regions=${ALL_REGIONS_QUERY}`}>
              여행 조건 정하러 가기
            </Link>
          </Button>
        </div>
      </div>
    </div>
  );
}

export function BasketPageClient() {
  const { items, hydrated, remove, setPriority, setStayMinutes, clear } =
    useBasket();
  const router = useRouter();
  const [selectedRegion, setSelectedRegion] = useState<Region | null>(null);

  if (!hydrated) return <Placeholder />;
  if (items.length === 0) return <EmptyBasket />;

  // 바구니에 실제로 담긴 지역만 고르게 한다(REGIONS 선언 순서 유지).
  const regionsInBasket = REGIONS.filter((region) =>
    items.some((item) => item.content.region === region),
  );

  // 담긴 지역이 사라지면(마지막 항목 삭제 등) 선택을 전체로 되돌린다.
  const activeRegion =
    selectedRegion && regionsInBasket.includes(selectedRegion)
      ? selectedRegion
      : null;

  const canGenerate = items.length >= 2;
  const summaryRows = [
    {
      label: "지역",
      value: regionsInBasket.map((r) => REGION_LABELS[r]).join(", "),
    },
    { label: "담은 곳", value: `${items.length}곳` },
    {
      label: "꼭 가기",
      value: `${items.filter((item) => item.priority === "MUST").length}곳`,
    },
    { label: "머무는 시간", value: staySummary(items) },
  ];

  return (
    <div className="flex flex-col gap-8">
      <PageHeading
        title={`바구니에 담은 ${items.length}곳`}
        description="머무는 시간과 우선순위를 정해 두면 일정을 만들 때 반영해요."
      />

      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-[minmax(0,1fr)_348px]">
        <section
          aria-labelledby="basket-list-title"
          className={cn(CARD_CLASS, "@container")}
        >
          <div className={cn(CARD_HEAD_CLASS, "flex-wrap px-4")}>
            <h2
              id="basket-list-title"
              className="flex-1 text-base leading-6 font-semibold whitespace-nowrap"
            >
              담은 곳
            </h2>
            {regionsInBasket.length > 1 && (
              <RegionSelect
                options={toRegionOptions(regionsInBasket)}
                value={activeRegion}
                onChange={(id) =>
                  setSelectedRegion(
                    regionsInBasket.find((region) => region === id) ?? null,
                  )
                }
              />
            )}
            <button
              type="button"
              onClick={clear}
              className={SMALL_BUTTON_CLASS}
            >
              전체 비우기
            </button>
          </div>

          <ol className="divide-y divide-border border-y border-border">
            {items.map((item, index) =>
              activeRegion && item.content.region !== activeRegion ? null : (
                <BasketRow
                  key={item.content.id}
                  // 지역을 걸러 봐도 번호는 바구니에 담긴 순서를 따른다.
                  number={index + 1}
                  item={item}
                  onRemove={() => remove(item.content.id)}
                  onSetPriority={(priority) =>
                    setPriority(item.content.id, priority)
                  }
                  onSetStayMinutes={(minutes) =>
                    setStayMinutes(item.content.id, minutes)
                  }
                />
              ),
            )}
          </ol>

          <div className="bg-muted/50 px-4 py-4 @sm:px-6">
            <Link href="/explore" className={SMALL_BUTTON_CLASS}>
              <Icon name="plus" size={16} />
              탐색에서 더 담기
            </Link>
          </div>
        </section>

        <aside
          aria-labelledby="basket-summary-title"
          className={cn(
            CARD_CLASS,
            "lg:sticky lg:top-[calc(var(--header-h)+20px)]",
          )}
        >
          <div className="px-5 pt-5 pb-2">
            <h2
              id="basket-summary-title"
              className="text-base leading-6 font-semibold"
            >
              여행 준비
            </h2>
            <dl className="mt-2 divide-y divide-border">
              {summaryRows.map((row) => (
                <div
                  key={row.label}
                  className="flex items-start justify-between gap-4 py-3"
                >
                  <dt className="flex-none text-muted-foreground text-sm">
                    {row.label}
                  </dt>
                  <dd className="text-right text-sm font-medium break-keep">
                    {row.value}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
          <div className="flex flex-col gap-2.5 border-t border-border bg-muted/50 p-5">
            <Button
              size="lg"
              className="h-11 w-full"
              disabled={!canGenerate}
              onClick={() => router.push(conditionsHref(regionsInBasket))}
            >
              여행 날짜 고르기
            </Button>
            <p className="text-[13px] leading-5 text-muted-foreground">
              {canGenerate
                ? "다음 화면에서 날짜와 동행을 고를 수 있어요."
                : "2개 이상 담으면 일정을 만들 수 있어요"}
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
