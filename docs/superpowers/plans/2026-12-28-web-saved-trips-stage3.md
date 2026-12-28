# 웹 저장한 일정과 내 정보 (3단계) 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 저장한 일정을 서버 목록에서 읽어 지도와 함께 보고, 열고, 고치고, 지우며, 휴대폰에서는 내 정보가 메뉴를 맡게 한다.

**Architecture:** 목록과 상세는 React Query로 서버에서 읽는다. 일정 하나는 `/itineraries/[id]` 한 화면에서 보고 고치며, 저장 직후에도 그리로 옮긴다. 고치던 내용만 Zustand에 둔다. 지도는 이어지는 지도(`MapStage`)를 그대로 쓴다.

**Tech Stack:** Next.js 16 App Router, React 19(React Compiler), Tailwind 4 + CSS Modules, Zustand, React Query v5, Vitest + RTL, Biome 2, Bun.

**Spec:** `docs/superpowers/specs/2026-12-26-web-map-shell-redesign-design.md`의 "3단계". 시안은 아티팩트 "PickTrip 웹 개편 초안"의 "6차 3단계" 페이지이며 사용자가 승인했다(2026-12-28). 이슈 #439.

## Global Constraints

- 서버 API와 DB, 인증·토큰 저장 방식, 패키지, Next.js·React Compiler·TypeScript 설정은 바꾸지 않는다. 새 의존성을 넣지 않는다.
- `AppShell`은 `children`을 늘 같은 자리에 둔다.
- 서버가 준 정보에 없는 것을 지어내지 않는다. `lastModifiedAt`은 고친 때이지 저장한 때가 아니므로 "저장한 날"로 쓰지 않는다.
- 불러오지 못한 것과 없는 것을 다르게 보인다. `다시 시도`는 실제로 다시 요청한다.
- 지원 지역의 수를 셋으로 고정하지 않는다. `REGION_LABELS`, `REGIONS`를 쓴다.
- 큰 색 면적을 쓰지 않는다. 강조는 선과 움직임으로 하고, 움직임은 `motion-safe:`로만 켠다. 새 색과 글꼴은 없다.
- 누를 수 있는 것은 768px 미만과 `pointer-coarse`에서 44px 이상이다. 초점 모양은 `FOCUS_CLASS`를 쓴다.
- 누른 버튼이 사라지면 초점을 정한 곳으로 옮긴다. `document.body`로 떨어뜨리지 않는다.
- 문구는 해요체로 쓰고, 화면 문구와 주석은 한국어다. 주석은 까닭이 드러나지 않는 곳에만 쓴다.
- 기간은 화면 코드에서 늘 박 수(당일치기 0)이고, 서버의 일수와는 `itineraryService`에서만 바꾼다.
- 폭 경계는 768px, 1024px, 1280px이다.
- 커밋 메시지와 PR 본문에 어떤 AI 서명·출처 표기도 넣지 않는다.

## Review Focus

1. 다른 기기에서 이미 지운 일정을 열거나 지울 때: 열면 "지웠거나 없는 일정이에요"와 목록으로 가는 버튼이 보이고, 지우면 성공으로 본다. (T4, T5)
2. 저장 요청을 보낸 채 다른 화면으로 떠난 뒤 실패할 때: 고친 내용이 남고 알림이 뜬다. (T4)
3. 고치다가 세션이 끝나고 다른 회원으로 로그인할 때: 앞 회원의 목록·상세·고치던 내용이 보이지 않는다. (T1)
4. 사진이나 좌표가 없는 일정: 카드에는 분류 그림이 아닌 지도 그림, 지도에는 있는 곳만 보이고 번호는 건너뛰지 않은 채 목록과 같다. (T1, T5)
5. 저장한 일정이 많을 때: 화면에 가까운 카드만 상세를 받고, 카드를 빠르게 훑어도 길찾기를 카드마다 부르지 않는다. (T1, T5)

---

## 화면과 상태

| 상황 | `/itineraries` | `/itineraries/[id]` | 지도 |
|---|---|---|---|
| 세션·목록을 받는 중 | 카드 자리표시 | `ItinerarySkeleton` | 자리만 |
| 비로그인 | `LoginPrompt` "로그인하면 저장한 일정이 보여요" | 같음 | 없음 |
| 없음 | 담이, "아직 저장한 일정이 없어요", `장소 둘러보기` | "지웠거나 없는 일정이에요", `저장한 일정 보기` | 없음 |
| 실패 | "저장한 일정을 불러오지 못했어요", `다시 시도` | "일정을 불러오지 못했어요", `다시 시도` | 없음 |
| 있음 | 탭과 카드 | 보기 또는 고치기 | 있음(목록은 768px 이상) |

한 번 받은 목록이 있으면 다시 받다가 실패해도 그 목록을 그대로 둔다.

## File Structure

| 파일 | 맡은 일 | 작업 |
|---|---|---|
| `services/itineraryService.ts`, `types/itinerary.ts`, `lib/queryKeys.ts` | 목록·삭제 요청, `ItinerarySummary`, 쿼리 키 | T1 |
| `lib/savedTrips.ts` | 배지, 다가오는/지난 여행 나누기, 날짜 문구 | T1 |
| `hooks/useItineraries.ts` | 목록·상세 조회와 고치기·지우기 | T1 |
| `hooks/useAuth.tsx`, `hooks/useContentCoordinates.ts`, `hooks/useItineraryMapData.ts`, `app/itinerary/_lib/useItemPlaces.ts`와 시험 | 로그아웃 때 비우기, 쿼리 옵션 한 벌, 기다리지 않는 지도 데이터 | T1 |
| `hooks/contentDetailQuery.ts`, `hooks/useTripPhoto.ts`, `hooks/useTripMapData.ts` | 콘텐츠 상세 쿼리 한 벌, 첫 사진, 지도 기록을 먼저 쓰는 지도 데이터 | T1 |
| `stores/tripEditStore.ts` | 고치던 일정 | T1 |
| `app/itineraries/_components/{TripPhoto,ShareTripButton}.tsx` | 목록·내 정보·일정 화면이 함께 쓰는 사진과 공유 | T1 |
| `lib/mapRoutes.ts`, `stores/mapStageStore.ts`, `types/mapScene.ts`, `components/map/MapStage.tsx`, `components/layout/*`, `components/ui/{sidebar,sheet}.tsx`, `app/globals.css`, `hooks/useBlankMap.ts`, `app/itinerary/_lib/itineraryScene.ts`와 시험 | 새 주소의 지도, 여러 갈래의 길, 서랍 없애기 | T2 |
| `app/itinerary/**`(위에 적은 두 `_lib` 파일은 T1·T2가 끝난 뒤), `stores/itineraryDraftStore.ts`, `hooks/useGenerateItinerary.ts`, `app/itineraries/[id]/**` | 보기와 고치기 | T4 |
| `app/itineraries/page.tsx`, `app/itineraries/_components/Saved*` | 목록 | T5 |
| `app/mypage/**`, `app/collection/**`, `app/faq/_lib/faqs.ts`, `app/account-deletion/page.tsx` | 내 정보와 모아보기 | T6 |
| 옛 저장소, `hooks/useAuth.test.tsx`·`test/itineraryServer.tsx`의 옛 저장소 참조, 문서 | 정리 | T7 |

T1과 T2는 함께, T4·T5·T6은 둘이 끝난 뒤 함께, T7은 마지막이다. 작업마다 맡은 파일만 고친다. (T3은 비워 둔다.)

---

### T1: 데이터 바탕

**Interfaces — Produces:**

```ts
// types/itinerary.ts (SavedItinerarySummary는 T7에서 지운다)
export interface ItinerarySummary {
  itineraryId: string; title: string; region: Region;
  travelDate: string | null; duration: number; // 박 수
  lastModifiedAt: string;
}
// services/itineraryService.ts
getItineraries(accessToken?: string): Promise<ItinerarySummary[]>   // GET /api/v1/itineraries
deleteItinerary(itineraryId: string, accessToken?: string): Promise<void> // DELETE /api/v1/itineraries/{id}
// lib/queryKeys.ts
export const ITINERARIES_QUERY_KEY = ["itineraries"] as const;
export const itineraryListKey = (uid: string) => ["itineraries", uid, "list"] as const;
export const itineraryDetailKey = (uid: string, id: string) => ["itineraries", uid, "detail", id] as const;
// lib/savedTrips.ts — today는 "YYYY-MM-DD"
interface TripBadge { label: string; isPast: boolean }
tripBadge(trip: Pick<ItinerarySummary, "travelDate" | "duration">, today: string): TripBadge | null
splitTrips(trips: ItinerarySummary[], today: string): { upcoming: ItinerarySummary[]; past: ItinerarySummary[] }
formatTripDates(travelDate: string | null, nights: number): string | null
formatTripLine(trip: ItinerarySummary): string
// hooks/useItineraries.ts
useItineraries(): { items: ItinerarySummary[]; status: "loading" | "guest" | "error" | "ready"; isFetching: boolean; refetch(): void }
useItinerary(id: string): { data: ItineraryResponse | null; status: "loading" | "guest" | "error" | "notFound" | "ready"; isFetching: boolean; refetch(): void }
useItineraryDetail(summary: ItinerarySummary | null, isEnabled?: boolean): ItineraryResponse | null // 목록 카드용
useModifyItinerary(): { saveDays(id: string, days: Day[]): Promise<ItineraryResponse>; rename(id: string, title: string): Promise<ItineraryResponse> } // 실패하면 던진다
useDeleteItinerary(): (id: string) => Promise<void> // 실패하면 던진다
// hooks/useTripPhoto.ts — undefined는 받는 중, null은 없음
useTripPhoto(detail: ItineraryResponse | null): string | null | undefined
// hooks/useTripMapData.ts
useTripMapData(itineraryId: string | null, days: Day[], canKeep: boolean): ItineraryMapData
// stores/tripEditStore.ts
edits: Record<string, Day[]>; saving: string[];
begin(id, days); change(id, (days: Day[]) => Day[]); discard(id): Day[] | null; restore(id, days);
startSaving(id): boolean; endSaving(id, isSaved: boolean); reset()
// app/itineraries/_components
<TripPhoto summary={ItinerarySummary} today={string} sizes={string} hasBadge?={boolean} className?={string} />  // 사진과 배지
<ShareTripButton itineraryId title variant={"icon" | "bar"} isDisabled?={boolean} />
```

규칙:

- `tripBadge`는 앱의 `getTripBadge`(`app/utils/itineraryHistory.ts`)와 같다: 출발 전 `D-n`, 출발일 `D-DAY`, 출발 뒤 종료일까지 `여행 중`, 그 뒤 `지난 여행`, 날짜가 없으면 `null`. 날짜 차이는 `Date.UTC`로 센다.
- `splitTrips`: 다가오는 쪽은 출발일이 이른 차례이고 날짜 없는 것은 맨 뒤, 지난 쪽은 늦은 차례다. 같은 날이면 받은 차례를 지킨다.
- `formatTripDates("2027-01-16", 1)` → `"1월 16일(토)~17일(일)"`, 달이 바뀌면 `"1월 31일(일)~2월 1일(월)"`, 당일치기 `"1월 9일(토)"`, 올해가 아니면서 지난 여행이면 앞에 연도를 붙이지 않는다. 대신 `formatTripLine`이 지난해 이전이면 `"2025년 "`을 날짜 앞에 붙인다. `formatTripLine` → `"영주 · 1월 16일(토)~17일(일) · 1박 2일"`, 날짜가 없으면 `"영주 · 1박 2일"`.
- 목록과 상세는 `status === "authenticated"`이고 회원의 `uid`를 알 때만 조회한다. `staleTime` 30초, `refetchOnWindowFocus: true`. 다른 기기에서 고친 것이 보여야 한다.
- `useItineraryDetail`은 키 `["itineraries", uid, "card", id, lastModifiedAt]`, `staleTime: Infinity`로 받는다. 목록이 새 `lastModifiedAt`을 주면 키가 바뀌어 저절로 다시 받고, 같은 일정의 앞 값은 새 값이 올 때까지 보인다(`placeholderData`는 `itineraryId`가 같을 때만). 받으면 상세 캐시(`itineraryDetailKey`)도 채워 일정이 바로 열리게 하고, 상세 캐시의 `lastModifiedAt`이 같으면 묻지 않고 그것을 쓴다. 상세 캐시에는 응답 뒤에도 회원이 같을 때만 쓴다.
- 상세가 `ITINERARY_NOT_FOUND`이거나 `err instanceof ApiError`의 `status`가 404면 `notFound`다. 잘못된 주소(UUID가 아님)는 서버가 400이나 500을 주므로, `id`가 UUID 모양이 아니면 묻지 않고 `notFound`로 본다.
- `saveDays`와 `rename`은 보내기 직전에 상세를 새로 받아 나머지 값(이름 또는 장소)을 그것으로 채운다. 앱에서 바꾼 이름이나 순서를 옛 값으로 덮지 않기 위해서다. `runAuthed` 안에서 보낼 때마다 `SESSION_QUERY_KEY`의 `uid`가 시작할 때와 같은지 보고, 다르면 보내지 않고 던진다. 응답이 온 뒤에도 한 번 더 보고, 다르면 캐시와 `tripEditStore`를 건드리지 않는다.
- 성공하면 상세 캐시를 응답으로 바꾸고 목록을 다시 받게 한다(`invalidateQueries`). `deleteItinerary`가 404면 성공으로 본다. 지우면 진행 중인 목록 조회를 `cancelQueries`로 멈춘 뒤(늦은 응답이 지운 것을 되살린다) 목록 캐시에서 빼고, 상세 캐시·지도 기록·고치던 내용을 지우고, `itineraryDraftStore`의 `phase`가 그 일정의 `saved`면 `reset()`한다.
- `useTripPhoto`: 방문 차례로 앞 3곳의 콘텐츠 상세를 하나씩 보며 첫 사진을 준다. 한 쿼리(`["trip-photo", ids]`) 안에서 `queryClient.fetchQuery(contentDetailQuery(id))`를 차례로 부른다. 한 곳을 받지 못하면 다음 곳을 본다.
- `contentDetailQuery(id)`는 지금 `useContentCoordinates`와 `useItemPlaces`에 두 번 적힌 옵션이다. 둘 다 이것을 쓰게 한다(`useItemPlaces.ts` 수정은 T1이 한다).
- `useItineraryMapData(days, { isSettled })`: `isSettled`(기본 false)면 바뀐 날도 600ms를 기다리지 않고 길을 찾는다. `useTripMapData`는 `canKeep`일 때 이것을 켠다.
- `isSettled`일 때도 `settled`를 지금 날들로 맞춰 둔다. 그러지 않으면 고치기를 시작하는 순간 바꾸지 않은 날의 길이 600ms 동안 사라진다.
- 지도 기록은 `useTripMapData`가 `useLayoutEffect`에서 `hydrate()`를 불러 읽는다. 탈퇴하면 기록을 모두 지운다(`itineraryMapSnapshotStore.clear()`).
- `useTripMapData`: 지도 기록(`itineraryMapSnapshotStore`)이 장소가 있는 날과 맞으면(`coversDays`) 그것을, 아니면 `useItineraryMapData`를 쓴다. 기록을 읽기 전(`hydrated === false`)에는 아무것도 조회하지 않고 `loading`이다. `canKeep`이고 새로 푼 것이 빠짐없으면 기록에 남긴다. 고치는 중이면 `canKeep`은 false다.
- `tripEditStore`: `begin`은 고치던 것이 있으면 그대로 둔다. `change`·`discard`·`restore`는 그 일정을 저장하는 동안 아무것도 하지 않고, `change`는 고치는 중이 아닐 때도 그렇다. 키가 일정 id이고 남의 일정은 서버가 주지 않으므로 회원을 따로 적지 않는다. `endSaving(id, true)`만 고친 것을 지운다. `reset()`은 `edits`와 `saving`을 모두 비운다.
- `TripPhoto`는 화면에 가까워졌을 때(`IntersectionObserver`, `rootMargin: "300px"`) 상세를 받는다. `IntersectionObserver`가 없으면 바로 받는다. 사진이 없으면 지도 그림(hugeicons), 받는 중이면 회색 자리다. 배지는 왼쪽 위에 두고 지난 여행은 흰 바탕이다. 사진은 장식이라 `alt=""`다. `hasBadge`는 기본이 true다.
- `ShareTripButton`: 누르면 링크를 만든다. 손으로 누르는 화면에서 `navigator.share`가 있으면 공유 창을, 아니면 복사하고 "공유 링크를 복사했어요"를 알린다. 공유 창을 닫은 것(`AbortError`)은 조용히 끝낸다. 둘 다 막히면 대화상자에 링크와 `복사`(지금의 `LinkField`, 이 폴더로 옮긴다)를 보인다. 만드는 데 실패하면 서버의 말을 알림으로 보인다. 주소는 `${window.location.origin}/share/${token}`이다. 만드는 동안 두 번 누르지 못한다.
- `useAuth`: 지금 `FAVORITES_QUERY_KEY`를 지우는 세 곳에서 `ITINERARIES_QUERY_KEY`도 지우고, `dropDraft`에서 `tripEditStore.reset()`을 부른다.

- [ ] `lib/savedTrips.test.ts`: 위 배지 다섯 경우(2박 여행의 둘째 날 `여행 중` 포함), 나누기와 차례, 날짜 문구 네 경우를 표로 적어 실패를 확인하고 구현한다
- [ ] `services/itineraryService.test.ts`: 목록의 기간이 박 수로 바뀌고, 삭제가 토큰을 실어 보내는지
- [ ] `hooks/useItineraries.test.tsx`: 비회원은 요청하지 않는다 / 받은 뒤 다시 받기가 실패하면 목록이 남는다 / UUID가 아니면 요청 없이 `notFound` / 이름을 바꿀 때 앱에서 바뀐 장소 순서가 그대로 실린다 / 보내는 사이 회원이 바뀌면 PATCH를 보내지 않는다 / 404 삭제는 성공이고 목록에서 빠진다 / 삭제가 실패하면 목록이 그대로다
- [ ] `hooks/useTripPhoto.test.tsx`: 첫 곳에 사진이 없으면 둘째 곳 / 첫 곳을 받지 못해도 둘째 곳 / 셋 다 없으면 `null`
- [ ] `hooks/useTripMapData.test.tsx`: 맞는 기록이 있으면 콘텐츠와 길찾기를 부르지 않는다 / 순서가 다르면 새로 푼다 / 고치는 중에는 남기지 않는다
- [ ] `stores/tripEditStore.test.ts`, `ShareTripButton.test.tsx`(복사 성공, 복사 막힘 → 대화상자, 공유 창 닫음, 실패), `TripPhoto.test.tsx`
- [ ] `hooks/useAuth.test.tsx`: 로그아웃·탈퇴·다른 회원 로그인에서 일정 캐시와 고치던 내용이 비는지 더한다
- [ ] `bunx vitest run <맡은 파일>`, `bunx tsc --noEmit`, `bunx biome check <맡은 파일>` 통과

### T2: 지도와 화면 틀

**Interfaces — Produces:**

```ts
type MapRoute = "chat" | "history" | "basket" | "itinerary" | "saved" | "trip"; // /itineraries, /itineraries/<한 칸>
MapScene["owner"]에 "saved" | "trip"
interface SceneLine { path: LatLng[]; isRoad: boolean }
MapScene.lines?: SceneLine[]          // line을 대신한다. 지금 쓰는 곳(itineraryScene 등)도 함께 바꾼다
mapStageStore.blankOwner: MapScene["owner"] | null; setBlank(owner, isBlank: boolean): void // 끌 때는 자기 것일 때만
hooks/useBlankMap.ts: useBlankMap(owner: "saved" | "trip", isBlank: boolean): void // 화면을 떠나면 끈다
```

- `saved`와 `trip`은 `isPageScrolled`다. 패널 너비는 `saved` `clamp(420px, 41vw, 580px)`, `trip`은 `itinerary`와 같다. `trip`의 휴대폰 지도 높이도 `itinerary`와 같다(`globals.css`).
- 아래의 `isBlank`는 `mapRoute`가 `saved`나 `trip`이고 `blankOwner === mapRoute`인 것이다. 주인을 보지 않으면 앞 화면의 정리가 새 화면의 표시를 지운다.
- `/itineraries/`처럼 빈 칸은 `trip`이 아니다. `mapRoutes.test.ts`가 `/itineraries`를 `null`로 보는 줄은 바꾼다.
- CSS는 명시도가 같으므로 지도를 없애는 규칙을 1024px 규칙과 `trip`의 휴대폰 높이 규칙 뒤에 둔다.
- 지도를 보이는 때: `trip`은 회원이고 `!isBlank`, `saved`는 거기에 768px 이상까지. 휴대폰의 목록에서는 지도를 만들지 않아 SDK를 받지 않는다. 세션을 확인하는 동안에도 만들지 않는다.
- 지도가 없을 때(`data-map-blank`, 휴대폰의 `saved`, 그리고 `saved`·`trip`에서만 `html:not([data-member])`)는 `.map { display: none }`, `.column { flex: 1; width: auto }`, `.body { width: 100%; max-width: 760px; margin-inline: auto }`이고 `--map-h`는 0이다. 접은 바구니와 같은 규칙이며, 비회원의 `/basket`과 `/itinerary`는 바꾸지 않는다. `data-map-blank`는 `app-stage`에 적는다.
- `MapStage`는 `lines`를 모두 그리고, 내용이 같은 길은 다시 그리지 않는다. 바뀐 길만 지우고 그린다. 길이 줄면 남은 폴리라인을 지도에서 뺀다. `SceneLine`은 `types/mapScene.ts`에서 내보낸다.
- 서랍을 없앤다: `MemberTopBar`의 메뉴 버튼, `SidebarProvider`의 `isMobileOpen`·`setIsMobileOpen`·`mobileTriggerRef`, `Sidebar`의 `Sheet`, 쓰는 곳이 없어진 `ui/sheet.tsx`, `AppSidebar`에서 서랍을 닫던 곳들. 768px 미만에서 사이드바는 `hidden md:flex`인 채로 두고, `⌘B`는 `preventDefault()`도 하지 않고 지나간다. `MemberTopBar`에는 로고만 남고 왼쪽 여백은 16px이다.
- 하단 탭의 `내 정보`는 `/mypage`, `/itineraries`, `/collection`, `/favorites`와 그 아래에서 현재 위치다. `MY_PAGE_NAV`는 사이드바도 쓰므로 그대로 두고 `BottomTabBar`에서만 넓힌다.
- 휴대폰의 `/mypage`에는 같은 링크가 본문에 있으므로 `AppShell`에서 `memberClass` 안쪽에 감싸는 요소를 하나 더 두어 768px 미만에서만 감춘다. `MemberFooter`는 바꾸지 않는다.
- `buildDayScene`은 `owner`를 받는다(기본 `"itinerary"`).

- [ ] `lib/mapRoutes.test.ts`: `/itineraries` → `saved`, `/itineraries/abc` → `trip`, `/itineraries/abc/x` → `null`
- [ ] `MapStage.test.tsx`: 길 두 갈래가 폴리라인 둘, 하나만 바뀌면 하나만 다시 만든다
- [ ] `AppShell.test.tsx`: `메뉴 열기` 버튼으로 위쪽 줄을 찾던 것을 로고로 바꾼다 / 휴대폰의 `/itineraries`는 지도를 만들지 않는다 / 비회원·`isBlank`는 `data-map-blank` / `/itineraries`에서 `/itineraries/x`로 옮겨도 지도와 `children`이 다시 마운트되지 않는다
- [ ] `BottomTabBar.test.tsx`: 위 네 주소에서 `내 정보`가 현재 위치 / `AppShell.test.tsx`의 서랍 묶음을 지우고 휴대폰에서 `⌘B`가 아무 일도 하지 않는지 더한다. 위쪽 줄은 `data-slot="member-top-bar"`로 찾는다
- [ ] `shell.module.test.ts`의 화면 만들기에 회원 여부와 `isBlank`를 더해 새 주소의 규칙을 지킨다
- [ ] 맡은 파일의 vitest, tsc, biome 통과

### T4: 일정 열기와 고치기

**Files:** Create `app/itineraries/[id]/page.tsx`, `app/itineraries/[id]/_components/{TripClient,TripView,TripTitle}.tsx`와 시험. Modify `app/itinerary/_components/{ItineraryColumn,DraftView,ItineraryClient}.tsx`, `app/itinerary/_lib/itineraryScene.ts`, `stores/itineraryDraftStore.ts`, `hooks/useGenerateItinerary.ts`, `app/basket/_components/BasketPageClient.tsx`(283행, `UnsavedPlan`), `app/chat/_components/ChatClient.tsx`(58~62행, 223행). Delete `SavedView`, `ShareButton`, `useMapSnapshot`과 시험. `hooks/useGenerateItinerary.test.tsx`, `stores/itineraryDraftStore.test.ts`, `DraftView.test.tsx`에서 없앤 동작의 시험을 고치거나 지운다. `ShareButton`은 T5가 옛 목록을 지운 뒤라야 지울 수 있으므로 T7에서 지운다.

**Consumes:** T1의 `useItinerary`, `useModifyItinerary`, `useTripMapData`, `tripEditStore`, `ShareTripButton`, `itineraryDetailKey`; T2의 `useBlankMap`, `owner: "trip"`, `lines`.

`ItineraryColumn`의 props를 바꾼다: `share`·`banner`·`actionBar`는 그대로, `selectedDay: number`, `onSelectDay(index)`, `onEdit?: (change: (days: Day[]) => Day[]) => void`(없으면 보기만 하고 `DayCard`에 조작을 넘기지 않으며 `장소 더하기`도 없고 `DayRouteInfo`의 `canReorder`는 false다), `owner: "itinerary" | "trip"`, `heading?: ReactNode`(없으면 지금 제목), `topRow?: ReactNode`(있으면 `HomeLink`와 `share` 줄 대신 이것만 그린다).

- 보기: 맨 위에 `저장한 일정`으로 가는 링크, 제목은 저장한 이름(`h1`)과 연필 버튼(`aria-label="일정 이름 바꾸기"`), 아래 버튼은 `공유`와 `일정 수정`. 날짜 탭과 시간표, 지도는 지금과 같다.
- 이름: 연필을 누르면 제목 자리에 칸이 열린다. 30자까지, 앞뒤 공백을 빼고 비면 저장할 수 없다. 이미 30자가 넘는 이름은 자르지 않고 보인다. `Esc`와 `취소`로 닫으면 연필로 초점이 돌아간다. 저장하면 "일정 이름을 바꿨어요". 실패하면 칸을 연 채 까닭을 보인다. 이름이 그대로면 요청 없이 닫는다.
- 고치기: `일정 수정`을 누르면 `tripEditStore.begin`. 맨 위 줄은 `수정 그만두기` 버튼(취소와 같다), 안내는 "고치는 중이에요. 저장해야 일정에 남아요.", 아래 버튼은 `취소`와 `변경사항 저장`. 바꾼 것이 없으면(순서·장소·고정이 서버의 것과 같으면) 저장이 꺼진다. 장소가 하나도 없으면 "저장할 장소가 없어요"를 보이고 꺼진다. 공유와 연필은 고치는 동안 없다. 들어가면 초점은 `수정 그만두기`로 간다.
- 취소: 바꾼 것이 있으면 "바꾼 내용을 버렸어요" `되돌리기`. 되돌리면 고치던 상태로 돌아간다. 없으면 조용히 보기로 간다. 초점은 `일정 수정`으로 간다.
- 저장: 성공하면 보기로 돌아가 "변경사항을 저장했어요", 초점은 `일정 수정`. 실패하면 고치던 것이 남고 `SaveError`를 보인다. 떠난 뒤 실패하면 "바꾼 내용을 저장하지 못했어요. 저장한 일정에서 다시 저장해 주세요." 알림에 `열기`를 두어 그 일정으로 간다.
- 고치던 채 떠났다 돌아오면 고치기로 열린다. 저장하는 중이면 고칠 수 없는 채로 열린다.
- `/itinerary`에서 처음 저장하면 `save()`가 상세 캐시를 채우고 목록을 다시 받게 한다. `ItineraryClient`는 `phase`가 `saved`면 `/itineraries/{id}`로 `router.replace`하고(그동안 `ItinerarySkeleton`), 저장하던 중이었으면 "일정을 저장했어요"를 알린다. `reset()`은 옮겨 간 `TripClient`가 한다(`phase`가 `saved`이고 id가 같을 때). `ItineraryClient`가 비우면 비어 있다고 보고 바구니로 보내는 것과 겹친다. 저장이 끝났을 때 주소가 `/itinerary`가 아니면 `DraftView`의 저장 함수가 `reset()`하고 "일정을 저장했어요" `열기`를 알린다. 뒤로 가면 바구니다.
- `useMapSnapshot`을 지워도 요청은 늘지 않는다. 옮겨 간 화면의 `useTripMapData`가 이미 받아 둔 콘텐츠 상세와 길찾기 캐시로 기록을 남긴다.
- `itineraryDraftStore`에서 `savedEdit`, `isSavingChanges`, `beginSaveChanges`, `failSaveChanges`, `replaceSaved`를, `useGenerateItinerary`에서 `saveChanges`, `saveError`, `recordSaved`를 없앤다. 회원이 바뀌었는지는 `turn`이 이미 지킨다. 바구니와 대화의 "저장하지 않은 일정" 판단은 `savedEdit`만 빼고 지금과 같다. `isSavingChanges`를 보던 세 곳(`ItineraryClient`의 `canStart`, 바구니, 대화)은 그냥 지운다. 저장한 일정과 만드는 일정이 이제 서로 덮지 않으므로 막을 까닭이 없다.
- `save()`는 보낼 때의 `uid`를 기억해 응답 뒤에도 같을 때만 상세 캐시를 채우고 목록을 다시 받게 한다.
- 응답에는 동행이 없으므로 저장한 일정의 여행 요약에 동행 줄은 없다. 지어내지 않는다.
- `isEditedDay`는 지금 `SavedView`의 규칙(`wasEdited` 포함)을 옮긴다.
- 문서 제목은 "저장한 일정", `robots: { index: false }`. `page.tsx`는 `params`를 `Promise`로 받는다.

- [ ] `TripClient.test.tsx`(실물 스토어와 `test/itineraryServer.tsx`를 쓴다): 보기에는 순서 버튼이 없다 / 수정→순서 바꾸기→저장이 바뀐 `days`로 PATCH를 한 번 보내고 보기로 돌아온다 / 바꾸지 않으면 저장이 꺼져 있다 / 취소→되돌리기 / 저장 실패 뒤 고친 것이 남는다 / 떠난 뒤 실패하면 알림 / 이름 바꾸기 성공·빈 이름·실패·Esc / 404·실패·비회원 화면 / 다시 시도가 다시 요청한다 / 고치다 떠났다 오면 이어진다 / 누른 버튼이 사라질 때마다 초점이 `body`에 있지 않다
- [ ] `ItineraryClient.test.tsx`: 저장하면 `/itineraries/itinerary-1`로 `replace` / `saved`로 다시 들어와도 옮긴다
- [ ] `SavedView.test.tsx`가 지키던 동작 가운데 남는 것은 `TripClient.test.tsx`로 옮긴다
- [ ] 맡은 파일의 vitest, tsc, biome 통과

### T5: 저장한 일정 목록

**Files:** Modify `app/itineraries/page.tsx`. Create `app/itineraries/_components/{SavedTripsClient,SavedTripCard,DeleteTripDialog}.tsx`, `app/itineraries/_lib/{tripScene.ts,useTripPreview.ts}`와 시험(`today`는 바구니처럼 화면에 들어올 때의 날짜다). Delete `SavedItinerariesHeading`, `SavedItinerariesList`와 시험.

**Consumes:** T1의 `useItineraries`, `useItineraryDetail`, `useDeleteItinerary`, `useTripMapData`, `splitTrips`, `formatTripLine`, `TripPhoto`, `ShareTripButton`; T2의 `useBlankMap`, `owner: "saved"`, `lines`.

- 제목 `저장한 일정`(`h1`). 768px 미만에서는 앞에 `내 정보`로 가는 뒤로 링크를 둔다.
- 탭은 `aria-pressed` 버튼 둘: `다가오는 여행 N`, `지난 여행 N`. 처음에는 다가오는 여행이고, 그것이 없고 지난 여행만 있으면 지난 여행이다. 고른 탭이 비면 "다가오는 여행이 없어요" / "지난 여행이 없어요".
- 카드: 왼쪽 168px 사진(휴대폰은 위 136px), 이름(한 줄, 넘치면 줄임), `formatTripLine`, `일정 보기` 링크, 공유, 지우기. 이름과 사진도 같은 곳으로 가는 하나의 링크로 묶고 `일정 보기`까지 탭 멈춤이 겹치지 않게 사진 쪽은 `tabIndex={-1} aria-hidden`이다. 공유·지우기의 이름에는 일정 이름이 들어간다("하동 당일치기 지우기").
- 카드에 마우스를 올리거나 초점이 들어오면 250ms 뒤 그 일정을 지도에 보인다. 처음에는 첫 카드다. 새 일정의 상세와 좌표가 준비될 때까지 앞 장면을 그대로 둔다. 탭을 바꾸거나 카드를 지우면 첫 카드로 다시 잡고, 고른 탭이 비면 `clearScene("saved")`한다. 지금 보이는 카드는 `border-primary`로 표시한다. 768px 미만에서는 상세를 미리 받지도 표시하지도 않는다.
- `tripScene.ts`의 `buildTripScene({ summary, days, mapData, places })`: 모든 날의 핀을 첫날부터 이어진 번호로, 길은 날마다 한 갈래. 좌표가 없는 곳도 번호를 차지한다. 번호는 `point.number`에 앞날들의 `day.items.length` 합을 더한 것이다. `fit.key`는 일정 id와 장소들이다. 핀은 `isViewOnly`이고 `key`는 `item.itemId`다. `places`는 모든 날의 장소를 한 날로 묶어 `useItemPlaces`로 받는다.
- 지우기: `AlertDialog` "일정을 지울까요?" / "‘{이름}’ 일정을 지우면 되돌릴 수 없어요. 이 일정을 공유한 링크도 더는 열리지 않아요." / `취소` `지우기`. `AlertDialogAction`은 누르면 바로 닫히므로 `onClick`에서 `preventDefault()`하고 성공했을 때만 닫는다. 창은 카드가 아니라 `SavedTripsClient`에 하나만 둔다. `onCloseAutoFocus`에서 `preventDefault()`하고 초점을 직접 옮기며(취소하면 누른 `지우기`), 제목에는 `tabIndex={-1}`을 준다. 지우는 동안 두 버튼이 꺼지고 `지우는 중`이며 `Esc`로 닫히지 않는다. 성공하면 "일정을 지웠어요", 초점은 다음 카드의 `일정 보기`, 없으면 제목. 실패하면 창을 연 채 "지우지 못했어요. 잠시 후 다시 시도해 주세요."
- 카드는 `motion-safe`로 70ms씩 늦게 떠오르고, 사진은 올리면 조금 커진다.

- [ ] `tripScene.test.ts`: 1박 2일의 번호 1~4와 길 두 갈래, 좌표 없는 곳을 건너뛴 번호
- [ ] `SavedTripsClient.test.tsx`: 위 표의 다섯 상태 / 탭 나누기와 처음 탭 / 초점으로 지도가 바뀐다 / 빠르게 훑으면 마지막 카드만 조회한다 / 지우기 성공·취소·실패·이미 없음과 초점 / 휴대폰에서는 장면을 놓지 않는다
- [ ] 맡은 파일의 vitest, tsc, biome 통과

### T6: 내 정보와 모아보기

**Files:** Modify `app/mypage/_components/{MyPageClient,WithdrawSection}.tsx`(필요하면 `_components`에 나눈다), `app/collection/_components/{CollectionClient,CollectionLists}.tsx`, `app/faq/_lib/faqs.ts`, `app/account-deletion/page.tsx`(28행)와 시험.

**Consumes:** T1의 `useItineraries`, `splitTrips`, `tripBadge`, `formatTripLine`, `TripPhoto`.

- 제목은 `내 정보`다. 비회원 안내는 지금 그대로이고 제목만 바꾼다.
- 넓은 화면(1024px 이상)은 두 열: 왼쪽 `다가오는 여행` 카드와 `저장한 일정` 줄, 오른쪽 320px에 계정(별명, 연동 계정, 이메일이 있으면 이메일, 가입일, `로그아웃`), 모아 둔 것(`찜한 곳` → `/favorites`, `최근 본 곳` → `/collection#recent`, `모아보기` → `/collection`), `회원 탈퇴`.
- 좁은 화면은 계정, 다가오는 여행, 저장한 일정(가로로 넘김), 모아 둔 것, 도움말(`자주 묻는 질문`, `서비스 문의`, `이용약관`, `개인정보처리방침`, `계정 삭제 안내`), `로그아웃`과 `회원 탈퇴` 차례다. 도움말 묶음은 768px 미만에서만 보인다. 768px 이상에서는 푸터에 있다.
- `다가오는 여행`: `splitTrips(...).upcoming`에서 날짜가 있는 첫 일정. 흰 카드에 배지, 이름, `formatTripLine`, `일정 보기`, 오른쪽에 사진(`hasBadge={false}`). 카드 전체가 `/itineraries/{id}` 링크 하나다. 없으면 카드를 두지 않는다.
- `저장한 일정` 줄: 개수와 `전체 보기`. 다가오는 것부터 지난 것까지 최대 8개, 1280px 이상 4칸, 1024px 이상 3칸이고 넘치는 것은 감춘다. 좁은 화면은 152px 카드를 가로로 넘긴다. 받는 중에는 자리표시, 실패하면 "저장한 일정을 불러오지 못했어요"와 `다시 시도`, 없으면 "아직 저장한 일정이 없어요"와 `장소 둘러보기`.
- `찜한 곳`에는 최근 찜한 3곳의 작은 사진과 개수를 보인다. 불러오지 못했으면 개수 대신 "불러오지 못했어요"라고 쓴다. 받는 중에도 개수를 쓰지 않는다. `최근 본 곳`은 저장소를 읽은 뒤에만 센다.
- 로그아웃은 사이드바와 같이 끝난 뒤 `/`로 `replace`하고, 두 번 누르지 못한다.
- 탈퇴는 `AlertDialog`로 바꾼다. 실행 버튼은 `preventDefault()`로 창을 열어 두고, 처리하는 동안 `Esc`로도 닫히지 않는다. 지금 문구(30일 안에 되돌릴 수 있고 지나면 모두 삭제)를 그대로 싣고, 실패하면 창을 연 채 지금의 실패 문구를 `role="alert"`로 보인다.
- 모아보기의 저장한 일정은 `useItineraries`로 읽고 각 줄이 `/itineraries/{id}`로 간다. 받는 중과 실패는 찜한 곳과 같은 모양으로 보이고, 그때는 개수를 쓰지 않으며 "모두 비었음"으로 보지 않는다. 날짜가 없는 일정은 날짜 자리에 `날짜 미정`이라고 쓴다.
- FAQ 77행은 "'변경사항 저장'을 누르면 반영됩니다. 저장한 일정은 '저장한 일정'에서 다시 열 수 있고, 같은 계정으로 로그인한 다른 기기에서도 보입니다."로 바꾸고 12행 주석을 맞춘다. `account-deletion` 28행의 `마이페이지 → 화면 하단 회원 탈퇴`는 `내 정보 → 회원 탈퇴`로 바꾼다. 개인정보처리방침은 바꾸지 않는다.

- [ ] `MyPageClient.test.tsx`: 다가오는 여행이 앱의 규칙대로 하나 / 여행 중이 먼저 / 없으면 카드가 없다 / 목록 실패와 다시 시도 / 찜 실패를 0으로 쓰지 않는다 / 로그아웃 뒤 `/` / 탈퇴 성공·실패·취소
- [ ] `CollectionClient.test.tsx`: 일정 링크, 실패일 때 전체 빈 화면이 아니다
- [ ] 맡은 파일의 vitest, tsc, biome 통과

### T7: 정리와 문서

- [ ] `savedItinerariesStore`, `useSavedItineraries`, `useItineraryMapSnapshots`, `SavedItinerarySummary`, `itineraryMapSnapshotStore.pruneTo`와 그 시험, `ShareButton`, `ItineraryResult`의 `dayHeading`을 지운다. `useAuth`에서 부르는 곳도 지운다
- [ ] 브라우저에 남은 옛 목록(`pick-trip-saved-itineraries`와 `pick-trip-saved-itineraries:*`)은 회원이 확인될 때 지운다. 모두 서버에서 받은 일정이라 잃는 것이 없다. `lib/legacySavedTrips.ts`의 `dropLegacySavedTrips(): void`와 시험
- [ ] 설계 문서의 화면 표, 지도를 두지 않는 화면, 메뉴, 3단계를 고치고, `.agents/docs/client`와 `file-structure.md`에서 저장한 일정이 브라우저에만 있다는 설명을 고친다
- [ ] `bun run lint`, `bun run build`, `bun run test` 전체 통과
- [ ] 교차검증, 웹 E2E(1440·1180·820·390px, 키보드), 안드로이드 실기기 Chrome 확인
