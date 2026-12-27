import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

import { ApiError } from "@/lib/errors";
import { getSharedItinerary } from "@/services/shareService";
import { ShareCardImage } from "./_components/ShareCardImage";
import { SHARE_CARD_SIZE, type ShareCard, toShareCard } from "./_lib/shareCard";
import { loadSharePhotos } from "./_lib/sharePhotos";

// apiClient는 axios라 Next.js가 캐시하지 않은 데이터로 알아보지 못한다. 그대로 두면
// 한 번 그린 그림이 정적으로 굳어 일정이 바뀌거나 링크가 만료돼도 남을 수 있다.
export const dynamic = "force-dynamic";

// 메신저는 미리보기를 오래 기다리지 않는다. 일정과 사진을 모으는 일을 이 안에 끝낸다.
const LOAD_TIMEOUT_MS = 5000;
const SHARE_TIMEOUT_MS = 3000;

// 메신저 여럿이 한꺼번에 긁어 가도 다시 그리지 않되, 바뀐 일정과 만료된 링크는
// 10분 안에 반영한다. 사진이 빠졌으면 곧 다시 시도한다.
const CACHE_READY = "public, max-age=600, s-maxage=600";
const CACHE_INCOMPLETE = "public, max-age=60, s-maxage=60";
const CACHE_NONE = "no-store";

function pngResponse(body: ArrayBuffer, cacheControl: string): Response {
  return new Response(body, {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": cacheControl,
      // 공유 페이지처럼 그림도 검색에 노출하지 않는다.
      "X-Robots-Tag": "noindex",
    },
  });
}

async function defaultImage(cacheControl: string): Promise<Response> {
  const image = await readFile(join(process.cwd(), "public/og-image.png"));
  return pngResponse(Uint8Array.from(image).buffer, cacheControl);
}

// ImageResponse는 응답을 보내기 시작한 뒤에 그리므로, 끝까지 그려 본 다음 돌려줘야
// 실패했을 때 다른 그림으로 바꿀 수 있다.
async function render(
  card: ShareCard,
  photos: ArrayBuffer[],
): Promise<ArrayBuffer> {
  // satori는 WOFF2를 읽지 못해, 같은 글꼴에서 카드에 쓰는 글자만 뽑아 WOFF로 둔 파일이다.
  const [font, wordmark] = await Promise.all([
    readFile(
      join(
        process.cwd(),
        "src/app/fonts/paperlogy/Paperlogy-6SemiBold-og.woff",
      ),
    ),
    readFile(join(process.cwd(), "public/wordmark.png")),
  ]);
  return new ImageResponse(
    <ShareCardImage
      card={card}
      photos={photos}
      wordmark={Uint8Array.from(wordmark).buffer}
    />,
    {
      ...SHARE_CARD_SIZE,
      fonts: [{ name: "Paperlogy", data: font, weight: 600, style: "normal" }],
    },
  ).arrayBuffer();
}

// satori는 크기를 읽지 못한 사진이 하나만 있어도 그림 전체를 포기한다. 어느 사진인지
// 알려 주지 않으므로 한 장씩 아주 작게 그려 보고 고른다.
async function pickDrawable(photos: ArrayBuffer[]): Promise<ArrayBuffer[]> {
  const size = { width: 1, height: 1 };
  const results = await Promise.allSettled(
    photos.map((photo) =>
      new ImageResponse(
        // biome-ignore lint/performance/noImgElement: ImageResponse는 next/image를 그리지 못한다
        <img src={photo as unknown as string} alt="" {...size} />,
        size,
      ).arrayBuffer(),
    ),
  );
  return photos.filter((_, i) => results[i].status === "fulfilled");
}

interface ShareImageProps {
  params: Promise<{ id: string }>;
}

// 오류를 잡아도 기록하지 않는다. 주소에 든 공유 토큰이 로그에 남지 않게 한다.
export default async function Image({
  params,
}: ShareImageProps): Promise<Response> {
  const { id: token } = await params;
  const deadline = AbortSignal.timeout(LOAD_TIMEOUT_MS);

  let itinerary: Awaited<ReturnType<typeof getSharedItinerary>>;
  try {
    itinerary = await getSharedItinerary(
      token,
      AbortSignal.any([deadline, AbortSignal.timeout(SHARE_TIMEOUT_MS)]),
    );
  } catch (error) {
    // 만료·없는 링크는 다시 물어도 같다. 서버 장애라면 다음 요청에서 다시 시도한다.
    const isGone = error instanceof ApiError && error.status === 404;
    return defaultImage(isGone ? CACHE_READY : CACHE_NONE);
  }

  try {
    const card = toShareCard(itinerary);
    const { photos, isIncomplete } = await loadSharePhotos(
      itinerary.days.flatMap((day) => day.items.map((item) => item.contentId)),
      deadline,
    );
    try {
      return pngResponse(
        await render(card, photos),
        isIncomplete ? CACHE_INCOMPLETE : CACHE_READY,
      );
    } catch {
      return pngResponse(
        await render(card, await pickDrawable(photos)),
        CACHE_INCOMPLETE,
      );
    }
  } catch {
    return defaultImage(CACHE_NONE);
  }
}
