import { getContentById } from "@/services/contentService";

// 서버가 대신 받아 오는 주소라 우리 콘텐츠의 사진 호스트로만 제한한다.
// (next.config.ts의 IMAGE_HOSTS와 같은 호스트)
const PHOTO_HOST = "tong.visitkorea.or.kr";
const MAX_PHOTOS = 3;
// 사진 없는 장소나 실패한 사진을 다음 장소로 메우되, 긴 일정을 다 뒤지지는 않는다.
const MAX_CANDIDATES = 6;
const DETAIL_TIMEOUT_MS = 2000;
const PHOTO_TIMEOUT_MS = 2000;
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

export interface SharePhotos {
  photos: ArrayBuffer[];
  /** 실패 때문에 사진이 모자란지. 원래 사진이 없는 일정과 캐시 시간을 달리한다. */
  isIncomplete: boolean;
}

export function toPhotoUrl(raw: string): string | null {
  if (!URL.canParse(raw)) return null;
  const url = new URL(raw);
  if (url.protocol === "http:") url.protocol = "https:";
  if (url.protocol !== "https:" || url.host !== PHOTO_HOST) return null;
  return url.href;
}

// 응답의 content-type은 image/jpg처럼 어긋난 값이 와서 믿지 않고 앞 바이트로 가린다.
// 그림 엔진이 확실히 읽는 두 형식만 받고 BMP 등은 버린다.
function isSupportedImage(buffer: ArrayBuffer): boolean {
  const head = new Uint8Array(buffer.slice(0, 4));
  return [
    [0xff, 0xd8, 0xff],
    [0x89, 0x50, 0x4e, 0x47],
  ].some((signature) => signature.every((byte, i) => head[i] === byte));
}

// content-length는 없거나 틀릴 수 있어, 읽으면서 세다가 넘는 즉시 끊는다.
async function readPhoto(
  body: ReadableStream<Uint8Array>,
): Promise<ArrayBuffer | null> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  // 반복을 도중에 빠져나가면 스트림이 취소된다.
  for await (const chunk of body) {
    size += chunk.byteLength;
    if (size > MAX_PHOTO_BYTES) return null;
    chunks.push(chunk);
  }

  const photo = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    photo.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return photo.buffer;
}

async function fetchPhoto(
  url: string,
  deadline: AbortSignal,
): Promise<ArrayBuffer | null> {
  try {
    const response = await fetch(url, {
      // 리다이렉트를 따라가면 호스트 제한이 풀린다.
      redirect: "error",
      signal: AbortSignal.any([
        deadline,
        AbortSignal.timeout(PHOTO_TIMEOUT_MS),
      ]),
    });
    if (!response.body) return null;
    if (!response.ok) {
      await response.body.cancel();
      return null;
    }
    const photo = await readPhoto(response.body);
    return photo && isSupportedImage(photo) ? photo : null;
  } catch {
    return null;
  }
}

/** deadline이 지나면 그때까지 받은 사진만 돌려준다. */
export async function loadSharePhotos(
  contentIds: string[],
  deadline: AbortSignal,
): Promise<SharePhotos> {
  let hasFailure = false;
  const imageUrls = await Promise.all(
    [...new Set(contentIds)].slice(0, MAX_CANDIDATES).map(async (id) => {
      try {
        const detail = await getContentById(
          id,
          AbortSignal.any([deadline, AbortSignal.timeout(DETAIL_TIMEOUT_MS)]),
        );
        return detail.imageUrl;
      } catch {
        hasFailure = true;
        return null;
      }
    }),
  );

  let rest = [
    ...new Set(
      imageUrls.flatMap((raw) => {
        const url = raw && toPhotoUrl(raw);
        return url ? [url] : [];
      }),
    ),
  ];
  const photos: ArrayBuffer[] = [];
  while (photos.length < MAX_PHOTOS && rest.length > 0) {
    const missing = MAX_PHOTOS - photos.length;
    const loaded = await Promise.all(
      rest.slice(0, missing).map((url) => fetchPhoto(url, deadline)),
    );
    rest = rest.slice(missing);
    for (const photo of loaded) {
      if (photo) photos.push(photo);
      else hasFailure = true;
    }
  }

  return { photos, isIncomplete: hasFailure && photos.length < MAX_PHOTOS };
}
