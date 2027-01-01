import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { cache, type ReactNode } from "react";

import { ItineraryResult } from "@/app/itinerary/_components/ItineraryResult";
import type { ItemPlaces } from "@/app/itinerary/_lib/useItemPlaces";
import { DamiFace } from "@/components/DamiFace";
import { KakaoMapsPreload } from "@/components/layout/KakaoMapsPreload";
import { PAGE_CLASS, PageHeading } from "@/components/PageHeading";
import { FOCUS_CLASS } from "@/components/surfaceStyles";
import { Button } from "@/components/ui/button";
import { toLatLng } from "@/lib/geo";
import { formatDayDate } from "@/lib/itinerary";
import { fetchKakaoDirections } from "@/lib/kakaoDirections";
import { OPEN_GRAPH } from "@/lib/openGraph";
import { toRoutePoints } from "@/lib/routePoints";
import { cn } from "@/lib/utils";
import { getContentById } from "@/services/contentService";
import { getSharedItinerary } from "@/services/shareService";
import type { Day } from "@/types/itinerary";
import type { ItineraryMapData } from "@/types/map";
import { REGION_LABELS } from "@/types/region";
import { CopyLinkBox } from "./_components/CopyLinkBox";
import { SharedAiNotice } from "./_components/SharedAiNotice";
import { SHARE_CARD_SIZE } from "./_lib/shareCard";

// generateMetadata와 페이지 본문이 같은 공유 일정을 쓴다. apiClient는 fetch가
// 아니라 axios라 Next.js의 fetch 자동 메모이제이션이 걸리지 않으므로, React
// cache로 요청 단위 메모이제이션을 걸어 같은 요청 안에서 한 번만 호출한다.
const getShared = cache(getSharedItinerary);

// 일정에 담긴 장소의 상세. 좌표(지도)와 사진·분류(시간표)를 함께 여기서 꺼낸다.
const resolveDetails = cache(async (days: Day[]) => {
  const ids = [
    ...new Set(days.flatMap((d) => d.items.map((it) => it.contentId))),
  ];
  const details = await Promise.all(
    ids.map((id) => getContentById(id).catch(() => null)),
  );
  return new Map(ids.map((id, i) => [id, details[i]]));
});

async function resolvePlaces(days: Day[]): Promise<ItemPlaces> {
  const details = await resolveDetails(days);
  return Object.fromEntries(
    [...details].flatMap(([id, detail]) =>
      detail
        ? [[id, { imageUrl: detail.imageUrl, category: detail.category }]]
        : [],
    ),
  );
}

// 공유 페이지는 서버 컴포넌트라 클라이언트 지도 훅을 못 쓴다. 좌표·길찾기를
// 서버에서 미리 풀어 클라이언트 ItineraryMap island 에 props 로 넘긴다.
const resolveShareMapData = cache(
  async (days: Day[]): Promise<ItineraryMapData> => {
    const details = await resolveDetails(days);

    const mapDays = await Promise.all(
      days.map(async (d) => {
        const points = toRoutePoints(d.items, (id) => {
          const detail = details.get(id);
          return detail && toLatLng(detail.latitude, detail.longitude);
        });
        const route =
          points.length >= 2 ? await fetchKakaoDirections(points) : null;
        return { dayIndex: d.dayIndex, points, route };
      }),
    );

    return { status: "ready", days: mapDays };
  },
);

function formatDurationText(duration: number): string {
  return duration === 0 ? "당일치기" : `${duration}박 ${duration + 1}일`;
}

interface SharePageProps {
  params: Promise<{ id: string }>;
}

// 공유 링크는 링크를 받은 사람만 보는 페이지라 검색 결과에 노출하지 않는다.
// robots.txt로 /share를 막으면 크롤러가 본문을 읽지 못해 이 규칙도 볼 수 없고
// 링크 미리보기 스크래퍼까지 함께 막힐 수 있어, robots 메타태그로 처리한다.
// OG 메타데이터는 그대로 두므로 카카오톡 등의 공유 카드는 유지된다.
const NOINDEX: Metadata["robots"] = { index: false, follow: false };

export async function generateMetadata({
  params,
}: SharePageProps): Promise<Metadata> {
  const { id: token } = await params;

  let data: Awaited<ReturnType<typeof getShared>>;
  try {
    data = await getShared(token);
  } catch {
    // 만료되었거나 잘못된 링크. 페이지 본문과 같은 안내 성격의 메타데이터를 준다.
    // openGraph를 비우면 opengraph-image 파일이 끼어들어 없는 일정의 그림을 가리킨다.
    return {
      title: "공유된 일정",
      robots: NOINDEX,
      openGraph: { ...OPEN_GRAPH, url: "./" },
    };
  }

  const placeCount = data.days.reduce((sum, day) => sum + day.items.length, 0);

  const trip = `${REGION_LABELS[data.region]} ${formatDurationText(data.duration)}`;

  return {
    title: data.title,
    description: `${trip} 여행 일정 · ${data.travelDate} 출발 · 여행지 ${placeCount}곳`,
    robots: NOINDEX,
    // twitter 카드의 제목·설명·그림은 여기서 채워진다.
    openGraph: {
      ...OPEN_GRAPH,
      url: "./",
      title: data.title,
      images: [
        {
          // 파일 규칙에 맡기면 alt가 고정 문구가 된다. 일정 내용을 넣으려고 직접 적는다.
          url: `/share/${encodeURIComponent(token)}/opengraph-image`,
          ...SHARE_CARD_SIZE,
          type: "image/png",
          alt: `${data.title}, ${trip} 여행 일정`,
        },
      ],
    },
  };
}

function ShareFrame({ children }: { children: ReactNode }) {
  return (
    <main className={cn(PAGE_CLASS, "md:pt-8")}>
      <Link
        href="/"
        aria-label="PickTrip 홈"
        className={cn(
          "-ml-1.5 inline-flex min-h-11 items-center rounded-md",
          FOCUS_CLASS,
        )}
      >
        <Image
          src="/wordmark.png"
          alt=""
          width={350}
          height={102}
          preload
          className="h-7 w-auto"
        />
      </Link>
      {children}
    </main>
  );
}

export default async function SharePage({ params }: SharePageProps) {
  const { id: token } = await params;

  try {
    const data = await getShared(token);
    const placeCount = data.days.reduce(
      (sum, day) => sum + day.items.length,
      0,
    );
    // 좌표/길찾기 조회가 실패해도 공유 페이지 자체는 뜨게 한다.
    const [mapData, places] = await Promise.all([
      resolveShareMapData(data.days).catch(() => undefined),
      resolvePlaces(data.days).catch(() => undefined),
    ]);
    // 서버 해석이 실패하면(undefined) ItineraryResult가 클라이언트에서 다시
    // 풀어 지도를 그릴 수 있으므로 SDK가 필요하다. 해석은 됐는데 유효 좌표가
    // 하나도 없으면 ItineraryResult가 지도를 두지 않으므로 받지 않는다.
    const drawsMap =
      !mapData || mapData.days.some((day) => day.points.length > 0);
    const meta = [
      REGION_LABELS[data.region],
      formatDayDate(data.travelDate) ?? data.travelDate,
      formatDurationText(data.duration),
      `${placeCount}곳`,
    ];

    return (
      <ShareFrame>
        {/* 이 화면은 바로 일차 지도를 그린다. 하이드레이션을 기다리지 않고
            HTML 파싱 시점부터 Kakao Maps SDK를 받기 시작하게 한다. */}
        {drawsMap && <KakaoMapsPreload />}
        <div className="mt-6 border-b border-border pb-6 md:mt-10">
          <PageHeading title={data.title} description={meta.join(" · ")}>
            <CopyLinkBox />
          </PageHeading>
          <p className="mt-3 text-[13px] leading-5 text-muted-foreground">
            공유된 일정이에요. 보기만 할 수 있어요.
          </p>
        </div>

        {/* 저장한 일정처럼 제목과 일차 사이에 둔다. */}
        <SharedAiNotice days={data.days} />

        <div className="mt-6 md:mt-8">
          <ItineraryResult data={data} mapData={mapData} places={places} />
        </div>

        <div className="mt-8 flex flex-col items-start gap-4 border-t border-border pt-8 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-lg leading-7 font-semibold">
            나도 이런 일정 만들어볼까요?
          </p>
          <Button asChild>
            <Link href="/">PickTrip 시작하기</Link>
          </Button>
        </div>
      </ShareFrame>
    );
  } catch {
    return (
      <ShareFrame>
        <div className="flex flex-col items-center py-20 text-center md:py-28">
          <DamiFace mood="surprised" className="size-24 rounded-full" />
          <h1 className="mt-6 text-[26px] leading-8 font-semibold tracking-[-0.025em]">
            열 수 없는 링크예요
          </h1>
          <p className="mt-2 text-[15px] leading-6 text-muted-foreground">
            공유 기간이 끝났거나 주소가 잘못됐어요. 보낸 사람에게 새 링크를 받아
            주세요.
          </p>
          <Button asChild variant="outline" className="mt-6">
            <Link href="/">PickTrip 둘러보기</Link>
          </Button>
        </div>
      </ShareFrame>
    );
  }
}
