# 앱 일정 만들기 흐름 개편 (조건 먼저, 추천 바구니) Implementation Plan

> 대체됨 → `plans/2026-12-11-dami-stage1-recommend-basket.md` (스펙 `specs/2026-12-11-dami-chat-trip-flow-design.md`)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 앱에서 홈을 조건 입력 화면으로 바꾸고, 서버 추천 API가 바구니를 미리 채운 뒤 사용자가 바구니 탭에서 다듬어 일정을 만들게 한다.

**Architecture:** 서버에 `domain/recommendation`을 추가한다. 후보는 탐색과 같은 TourAPI 목록(`TourApiContentAdapter.fetchList`)에서 가져오고, 순수 클래스 `RecommendationPlanner`가 규칙 점수로 고른다. 앱은 `recommendationService`로 이를 부르고, 기존 로컬 바구니(`useBasket`)에 넣는다. 기존 `PrioritySelectScreen`은 바구니 탭 화면으로 바뀌고 `Priority` 스택 라우트는 사라진다.

**Tech Stack:** Spring Boot(Java 21, JUnit5, Mockito, MockMvc standalone), Expo/React Native(TypeScript, styled-components, Vitest), Bun.

**Spec:** `docs/superpowers/specs/2026-12-10-auto-recommend-flow-design.md`

## Global Constraints

- 서버: 기존 API 요청·응답 구조를 바꾸지 않는다. `UpdateBasketConditionsRequest`, `TravelCondition`, `Priority`, `ContentSummaryResponse` 그대로. DB 스키마 변경 없음.
- 서버: 외부 호출(TourAPI)은 기존 `TourApiContentAdapter`를 거친다(예외는 이미 `ContentException(CONTENT_PROVIDER_FAILED)`로 바뀜). Controller에 `@Transactional` 금지, Entity 직접 반환 금지.
- 웹(`client/`)은 건드리지 않는다. 서버 `AUGMENT` 모드는 그대로 둔다.
- 앱: 기존 디자인 토큰(`COLORS`, `FONT`)과 컴포넌트만 쓴다. 새 색·글꼴 금지.
- 앱 바구니 저장 방식은 그대로: 기기(`basketStorage`) 우선, 로그인 사용자는 일정 생성 직전 `syncBasketToServer()`.
- 추천 개수 기본값(일 수 기준): 1일 5, 2일 8, 3일 12, 4일 이상 일수×4. 한 번에 최대 50개(`RECOMMENDATION_MAX_SIZE = 50`, 서버 검증·앱 요청 모두). 커스텀 기간은 최대 30박이라 기본값이 50을 넘을 수 있다. 앱 내부 기간은 박 수(0=당일)이고 서버는 일 수(1=당일)다. 변환은 `nightsToApiDuration`.
- 카테고리 매핑: 앱 `ContentCategory`(소문자) ↔ 서버 `ContentCategory`(대문자) — `toUpperCase()`/`toLowerCase()`로 1:1(`food`↔`FOOD` 등 6종).
- 우선순위 매핑: 서버 `MUST_VISIT`/`PREFERRED`/`OPTIONAL` ↔ 앱 `must`/`good`/`optional`.
- 커밋 메시지·브랜치는 `.claude/skills/git-convention/SKILL.md`를 따른다. `main`에 직접 커밋하지 않는다.

## Review Focus

1. **추천 후보가 목표보다 적을 때**(작은 지역, TourAPI 결과 부족): 서버는 있는 만큼만 돌려주고 오류를 내지 않는다. 앱은 담긴 개수를 그대로 보여 주고 "더 담기"를 안내한다. → Task 1 `fewerCandidatesThanTarget_returnsAll`, Task 9 수동 확인.
2. **바구니가 이미 목표 개수 이상일 때 "추천받기"**: 추천 API를 부르지 않고 바구니 탭으로 간다. → Task 5 `needed가 0이면 0`.
3. **TourAPI 실패**: 앱이 멈추지 않고 "추천을 불러오지 못했어요" + 다시 시도 + 직접 담기를 보여 준다. 바구니는 바뀌지 않는다. → Task 2 `providerFailure_propagates`, Task 9 수동 확인.
4. **↻ 바꾸기 후보가 없을 때**: 원래 장소를 그대로 두고 "바꿀 만한 장소가 없어요"를 알린다. → Task 10 수동 확인, Task 1 `categoryFilter_noMatch_returnsEmpty`.
5. **로그인·재시작 후 바구니와 날짜 유지**: 로그인해도 항목이 남고, 재시작해도 미래 여행 날짜가 유지된다. → Task 6 테스트.

---

## Task 0: 이슈와 작업 브랜치

- [ ] **Step 1:** 사용자에게 확인을 받은 뒤 `.github/ISSUE_TEMPLATE/feature_request.md`로 `[Feature]` 이슈를 만든다(라벨 `feature`, `server`, `app`). 본문은 스펙 링크와 "의도" 요약.
- [ ] **Step 2:** git-convention 스킬대로 `feat/<이슈 번호>` 브랜치(필요하면 worktree)를 만든다.
- [ ] **Step 3:** 스펙과 이 계획 문서를 첫 커밋으로 넣는다.

```bash
git add docs/superpowers/specs/2026-12-10-auto-recommend-flow-design.md docs/superpowers/plans/2026-12-10-auto-recommend-flow.md
git commit -m "docs: 앱 추천 바구니 흐름 설계와 구현 계획 추가"
```

---

## Part A — server

모든 경로는 `server/src/main/java/travel_agency/pick_trip/` 기준, 테스트는 `server/src/test/java/travel_agency/pick_trip/` 기준.

### Task 1: 추천 선별 로직 `RecommendationPlanner`

**Files:**
- Create: `domain/recommendation/service/RecommendationPlanner.java`
- Create: `domain/recommendation/service/RecommendationCriteria.java`
- Create: `domain/recommendation/dto/response/RecommendedItem.java`
- Test: `domain/recommendation/service/RecommendationPlannerTest.java`

**Interfaces:**
- Produces:
  - `public record RecommendationCriteria(int duration, Set<TravelCondition> conditions, Set<String> excludeContentIds, Integer size, ContentCategory category)` — `duration`은 일 수(≥1). `conditions`·`excludeContentIds`는 null이면 빈 집합으로 정규화(compact constructor).
  - `public record RecommendedItem(ContentSummaryResponse content, Priority priority, String reason)`
  - `@Component public class RecommendationPlanner { public List<RecommendedItem> plan(List<ContentSummaryResponse> candidates, RecommendationCriteria criteria) }`
  - `static int defaultSize(int duration)`

**규칙 (테스트가 고정하는 값):**
- 목표 개수 `target = min(50, criteria.size() != null ? size : defaultSize(duration))`; `defaultSize`: 1→5, 2→8, 3→12, n≥4→n*4. 결과는 어떤 경우에도 `target`개를 넘지 않는다.
- 제외: `excludeContentIds`에 있는 것, `category == FESTIVAL`(목록 응답에 기간이 없어 날짜 검증 불가), 같은 `contentId` 중복(앞의 것만).
- `criteria.category() != null`이면 그 카테고리만 남기고, 아래 할당량(식사·실내) 없이 점수순 상위 `target`개.
- 점수(정수, 높을수록 우선. 동점은 후보 입력 순서 유지):
  - 스타일 일치 +3: `NATURE_FOCUSED`↔`NATURE`, `EXPERIENCE_FOCUSED`↔`EXPERIENCE`, `FOOD_FOCUSED`↔`FOOD`
  - 동행(`WITH_CHILD`·`WITH_PARENTS`·`WHOLE_FAMILY` 중 하나라도) + `contentTypeId == 14` +2 (기존 `ContentTypeCategory.resolveContentTypeId`의 FAMILY→문화시설 규칙과 같은 근거)
  - `INDOOR_ALTERNATIVE` + `category.isIndoor()` + `category != FOOD` +2
- 할당량(카테고리 지정이 없을 때):
  할당량은 목표 개수에 비례해 줄인다(앱이 모자란 만큼만 채울 때 `size`가 작으므로). `foodMin = min(duration, floor(target/3))`, `indoorMin = min(duration, floor(target/3))`, `foodMax = max(foodMin, min(duration*2, ceil(target/2)))`.
  1. `FOOD`를 점수순으로 `foodMin`개(있는 만큼) 먼저 고른다.
  2. `INDOOR_ALTERNATIVE`면 `CULTURE`를 점수순으로 `indoorMin`개(있는 만큼) 고른다.
  3. 나머지를 점수순으로 `target`까지 채우되 `FOOD`는 전체 `foodMax`개를 넘기지 않는다.
  4. 결과를 점수 내림차순(동점은 입력 순서)으로 정렬한다.
- 우선순위(최종 목록의 순위 `i`, 0부터, 개수 `n`): `i < ceil(n/3)` → `MUST_VISIT`, `i < ceil(2n/3)` → `PREFERRED`, 나머지 `OPTIONAL`.
- `reason` 문구(처음 맞는 것 하나):
  - 스타일 일치: `"{조건 label} 여행에 맞는 곳이에요"` (예: `"자연 위주 여행에 맞는 곳이에요"`)
  - 동행 가점: `"가족이 함께 둘러보기 좋은 곳이에요"`
  - 실내 가점: `"날씨와 상관없이 갈 수 있는 실내 장소예요"`
  - `FOOD`: `"여행 중 식사 장소로 담았어요"`
  - 그 외: `"이 지역에서 둘러보기 좋은 곳이에요"`

- [ ] **Step 1: 실패하는 테스트 작성** — 테스트용 후보는 `ContentSummaryResponse`를 `id`, `category`, `contentTypeId`만 바꿔 만드는 헬퍼로 만든다.
  - `defaultSize_byDuration`: `defaultSize(1)==5`, `(2)==8`, `(3)==12`, `(4)==16`
  - `excludesFestivalAndExcludedIds`: FESTIVAL 1개 + exclude된 1개 + 일반 3개 → 결과에 앞의 둘 없음
  - `fewerCandidatesThanTarget_returnsAll`: 후보 3개, duration 2 → 3개 반환, 예외 없음
  - `natureStyle_ranksNatureFirst`: conditions `{NATURE_FOCUSED}` → 결과 첫 항목 category NATURE, reason `"자연 위주 여행에 맞는 곳이에요"`
  - `foodQuota_atLeastDurationAndAtMostTwice`: duration 2, FOOD 후보 6개 + 기타 10개 → FOOD 개수 2 이상 4 이하
  - `indoorAlternative_includesCulture`: duration 1, `{INDOOR_ALTERNATIVE}`, CULTURE 후보가 목록 맨 끝 → 결과에 CULTURE 1개 이상
  - `priorityByRank`: 6개 선택 → 우선순위 `[MUST,MUST,PREFERRED,PREFERRED,OPTIONAL,OPTIONAL]`
  - `categoryFilter_returnsOnlyThatCategory`: category NATURE, size 1 → NATURE 1개
  - `categoryFilter_noMatch_returnsEmpty`: category NATURE인데 NATURE 후보 없음 → 빈 목록
  - `smallSize_neverExceedsTarget`: size 1, duration 2, category 없음, FOOD 5개 + NATURE 5개 → 정확히 1개
  - `targetCappedAt50`: size null, duration 31, 후보 80개 → 50개
- [ ] **Step 2: 실패 확인** — Run: `cd server && ./gradlew test --tests "*RecommendationPlannerTest"` → 컴파일 실패(클래스 없음)
- [ ] **Step 3: 구현** — 위 세 타입과 `RecommendationPlanner.plan`을 규칙대로 구현한다. 상태 없는 `@Component`.
- [ ] **Step 4: 통과 확인** — 같은 명령 → PASS
- [ ] **Step 5: 커밋** — `feat: 추천 후보 선별 규칙(RecommendationPlanner) 추가`

### Task 2: 추천 API `POST /api/v1/recommendations`

**Files:**
- Create: `domain/recommendation/dto/request/RecommendationRequest.java`
- Create: `domain/recommendation/dto/response/RecommendationResponse.java`
- Create: `domain/recommendation/service/RecommendationService.java`
- Create: `domain/recommendation/controller/RecommendationController.java`
- Modify: `gloal/security/SecurityConfig.java` (Content permitAll 줄 근처)
- Test: `domain/recommendation/service/RecommendationServiceTest.java`, `domain/recommendation/controller/RecommendationControllerTest.java`

**Interfaces:**
- Consumes: `RecommendationPlanner.plan`, `RecommendationCriteria`, `RecommendedItem` (Task 1); `TourApiContentAdapter.fetchList(ContentListRequest, Region)`
- Produces (JSON 계약, 앱 Task 4가 씀):
  - 요청 `RecommendationRequest(@NotNull Region region, @NotNull @Positive Integer duration, LocalDate travelDate, Set<TravelCondition> conditions, List<String> excludeContentIds, @Positive @Max(50) Integer size, ContentCategory category)` — `region`은 `"HADONG"` 같은 enum 이름.
  - 응답 `RecommendationResponse(List<RecommendedItem> items)` → `{"items":[{"content":{...ContentSummaryResponse},"priority":"MUST_VISIT","reason":"..."}]}`
  - `RecommendationService.recommend(RecommendationRequest): RecommendationResponse`

**후보 수집 (`RecommendationService`):**
- `fetchList(new ContentListRequest(region.name(), null, null, null, null, 0, 40), region)` (일반)
- `fetchList(new ContentListRequest(region.name(), "39", null, null, null, 0, 20), region)` (음식점)
- conditions에 `INDOOR_ALTERNATIVE`가 있으면 `"14"`(문화시설) size 20도 추가
- 세 결과의 `items()`를 이 순서로 이어 붙인다(중복은 Planner가 거름). `travelDate`는 이번엔 점수에 안 쓰고 받기만 한다.
- `ContentException`은 그대로 던진다(기존 `GlobalExceptionHandler`가 응답).

- [ ] **Step 1: 실패하는 테스트 작성**
  - Service `fetchesGeneralAndRestaurant_andPlans`: adapter mock이 일반·음식점 목록을 돌려주면 `fetchList`가 `contentTypeId` null과 `"39"`로 두 번 불리고, 결과 items가 비어 있지 않다.
  - Service `indoorAlternative_alsoFetchesCulture`: conditions에 `INDOOR_ALTERNATIVE` → `"14"` 호출 확인.
  - Service `providerFailure_propagates`: adapter가 `ContentException(CONTENT_PROVIDER_FAILED)` → 같은 예외.
  - Controller(standalone MockMvc + `GlobalExceptionHandler`) `validRequest_returns200`: `{"region":"HADONG","duration":2}` → 200, `$.items` 존재.
  - Controller `missingRegion_returns400`: `{"duration":2}` → 400.
  - Controller `zeroDuration_returns400`: `{"region":"HADONG","duration":0}` → 400.
  - Controller `size51_returns400`, `size50_returns200`.
- [ ] **Step 2: 실패 확인** — `./gradlew test --tests "*Recommendation*"` → 컴파일 실패
- [ ] **Step 3: 구현** — Controller는 `@RestController @RequestMapping("/api/v1/recommendations")`, `@PostMapping`에 `@Valid @RequestBody`. `SecurityConfig`에 `.requestMatchers(HttpMethod.POST, "/api/v1/recommendations").permitAll()`을 Content permitAll 줄 다음에 추가(주석 `// Recommendation - 비로그인 추천 허용`).
- [ ] **Step 4: 통과 확인** — `./gradlew test` 전체 → PASS
- [ ] **Step 5: 커밋** — `feat: 비로그인 추천 API(POST /api/v1/recommendations) 추가`

### Task 3: 서버 문서

**Files:**
- Modify: `.agents/docs/server/api-endpoints.md` (일정 공유 절 앞에 "추천" 절 추가: 표 한 줄 + 요청·응답 필드 + 규칙 요약)
- Create: `docs/adr/server/0021-rule-based-recommendation-from-tourapi.md` (기존 ADR 형식: 상태/날짜/스택, 이슈·결정·제약·논쟁. 결정 = TourAPI 목록 후보 + 규칙 점수, LLM·검수 필드 미사용. 제약 = 요청 한 번에 TourAPI 목록 호출 2~3회(캐시 없음, 비로그인 허용)를 TourAPI 일일 한도 안에서 감수한다. 논쟁 = 검수 필드가 비어 있음, 축제는 기간 정보가 없어 제외). 번호는 작성 시점에 `docs/adr/server/`의 다음 번호를 쓴다(추천 데이터 보강 세션도 ADR을 추가할 수 있음).
- Modify: `docs/adr/README.md` (목록에 0021 추가, 기존 형식대로)

- [ ] **Step 1:** 위 세 파일을 쓴다.
- [ ] **Step 2: 커밋** — `docs: 추천 API 명세와 ADR 0021 추가`

---

## Part B — app

모든 경로는 `app/` 기준. 테스트 실행: `cd app && bun run test:run <파일>`. 린트: `bun run lint`.

### Task 4: `recommendationService`

**Files:**
- Modify: `services/contentService.ts` — `ContentSummaryResponse` interface와 `toContent`를 `export`
- Modify: `services/basketService.ts` — `COMPANION_TO_API`, `STYLE_TO_API`를 `export`
- Create: `services/recommendationService.ts`
- Test: `services/recommendationService.test.ts` (`contentService.test.ts`처럼 `vi.hoisted`로 `apiClient.post` mock)

**Interfaces:**
- Consumes: Task 2 JSON 계약
- Produces:
  ```ts
  export interface RecommendationInput {
    regionId: string;            // 'hadong' 등 앱 지역 id
    nights: number;              // 0=당일
    travelDate: string | null;   // 'YYYY-MM-DD'
    companion: CompanionType | null;
    stylePrefs: StylePreference[];
    excludeContentIds: string[];
    size?: number;
    category?: ContentCategory;  // 앱 ContentCategory → 서버 enum 이름은 대문자
  }
  export interface RecommendedContent { content: Content; priority: Priority; reason: string }
  export const RECOMMENDATION_MAX_SIZE = 50;
  export function defaultRecommendationCount(nights: number): number  // min(50, 서버 defaultSize(nights+1))
  export async function fetchRecommendations(input: RecommendationInput): Promise<RecommendedContent[]>
  ```
- 요청 body: `{ region: regionId.toUpperCase(), duration: nightsToApiDuration(nights), travelDate, conditions: [COMPANION_TO_API[companion]?, ...stylePrefs.map(STYLE_TO_API)], excludeContentIds, size, category: category?.toUpperCase() }` (undefined 필드는 생략).

- [ ] **Step 1: 실패하는 테스트**
  - `defaultRecommendationCount`: `(0)==5`, `(1)==8`, `(2)==12`, `(3)==16`, `(30)==50`
  - `category: 'nature'` → body `category: 'NATURE'`
  - `fetchRecommendations` 요청: `{regionId:'hadong', nights:1, companion:'with_kids', stylePrefs:['nature_focused'], excludeContentIds:['a'], travelDate:'2026-12-20'}` → `post('/recommendations', { region:'HADONG', duration:2, travelDate:'2026-12-20', conditions:['WITH_CHILD','NATURE_FOCUSED'], excludeContentIds:['a'] })`
  - 응답 변환: `priority:'MUST_VISIT'` → `'must'`, `'PREFERRED'` → `'good'`, `'OPTIONAL'` → `'optional'`; `content`는 `toContent` 결과(`id`가 `contentId`)
- [ ] **Step 2: 실패 확인** — `bun run test:run services/recommendationService.test.ts` → FAIL
- [ ] **Step 3: 구현**
- [ ] **Step 4: 통과 확인** — 같은 명령 → PASS
- [ ] **Step 5: 커밋** — `feat: 앱 추천 API 클라이언트 추가`

### Task 5: 추천 개수 계산과 바구니 일괄 추가

**Files:**
- Create: `utils/recommendBasket.ts`
- Test: `utils/recommendBasket.test.ts`
- Modify: `hooks/useBasket.ts` — `addItems` 추가
- Modify: `contexts/AppStateContext.tsx` — `addItems`, `recommendationReasons` 노출

**Interfaces:**
- Produces:
  - `export function recommendationNeeded(nights: number, currentCount: number): number` → `max(0, defaultRecommendationCount(nights) - currentCount)`
  - `useBasket().addItems(entries: Array<{ content: Content; priority: Priority }>): Promise<void>` — 한 번의 `persist`로 추가, 이미 있는 `contentId`는 건너뜀(기존 `addItem`과 같은 항목 모양)
  - `AppStateValue.addItems` (위와 동일), `AppStateValue.recommendationReasons: Record<string, string>`, `AppStateValue.setRecommendationReasons(value: Record<string, string>): void` — 세션 상태(저장 안 함)

- [ ] **Step 1: 실패하는 테스트** — `recommendationNeeded(1, 0)==8`, `(1, 3)==5`, `(0, 5)==0`, `(0, 9)==0`
- [ ] **Step 2: 실패 확인** — `bun run test:run utils/recommendBasket.test.ts` → FAIL
- [ ] **Step 3: 구현** — `recommendationNeeded`, `addItems`, 컨텍스트 노출.
- [ ] **Step 4: 통과 확인** — 같은 명령 → PASS, `bun run lint` 통과
- [ ] **Step 5: 커밋** — `feat: 추천 결과를 바구니에 일괄 추가하는 기능 추가`

### Task 6: 로그인·재시작 시 바구니와 날짜 유지

**Files:**
- Modify: `services/loginTransition.ts`, `services/loginTransition.test.ts`, `navigation/RootNavigator.tsx:304`
- Modify: `utils/tripDate.ts`, `utils/tripDate.test.ts`
- Modify: `contexts/AppStateContext.tsx:307-318` (조건 복원 effect), `contexts/AppStateContext.tsx` `handleLogout`

로그인 시 바구니 비우기는 이슈 #91(`f67e3e4`)에서 일부러 넣은 것이다("게스트 항목이 로그인 후 일정에 섞임"). 새 흐름에서는 로그인 직전에 다듬은 바구니가 바로 그 사용자의 일정 재료이므로 유지로 바꾸고, 대신 **로그아웃 시 바구니 항목을 비운다**. 공용 기기에서 앞 사용자의 바구니가 다음 사용자에게 넘어가지 않게 하기 위해서다(여행 조건은 지금처럼 유지).

**Interfaces:**
- Produces:
  - `completeLogin({ setIsGuest }: { setIsGuest: (value: boolean) => void }): void` — 바구니를 비우지 않는다. 주석을 "추천받아 다듬은 바구니를 로그인 후에도 이어 쓴다(#91의 초기화를 되돌림). 서버와의 맞춤은 일정 생성 직전 동기화가 맡고, 다른 사용자로 넘어가는 경우는 로그아웃 시 비우기로 막는다"로 바꾼다.
  - `handleLogout`: `logout()`, `resetSessionState()`에 더해 `clearItems()`를 부른다(실패는 `console.warn`만, 로그아웃은 막지 않음). 세션 만료 경로(`resetSessionState`만 부르는 곳)는 같은 사용자가 다시 로그인하는 경우라 비우지 않는다.
  - `export function restoreStartDate(saved: string | null, today: Date): Date` (`utils/tripDate.ts`) — `saved`(YYYY-MM-DD)가 `today`(자정 기준) 이후이거나 같으면 그 날짜, 지났거나 null이면 `today`.

- [ ] **Step 1: 실패하는 테스트**
  - `loginTransition.test.ts`: 기존 "clearItems를 부른다" 기대를 "setIsGuest(false)만 부른다"로 바꾸고, 인자에 `clearItems`가 없음을 반영
  - `tripDate.test.ts`: `restoreStartDate('2026-12-20', 2026-12-10)` → 12-20; `('2026-12-01', 2026-12-10)` → 12-10; `('2026-12-10', 2026-12-10)` → 12-10; `(null, today)` → today
- [ ] **Step 2: 실패 확인** — `bun run test:run services/loginTransition.test.ts utils/tripDate.test.ts` → FAIL
- [ ] **Step 3: 구현** — `RootNavigator`의 호출을 `completeLogin({ setIsGuest })`로. 복원 effect에서 `startDate: restoreStartDate(conditions.travelDate, today)`, 주석을 새 규칙으로 고친다.
- [ ] **Step 4: 통과 확인** — 같은 명령 → PASS. 앱에서 로그아웃 → 바구니 탭이 비어 있고 홈의 지역·날짜는 그대로인지 확인.
- [ ] **Step 5: 커밋** — `fix: 로그인·재시작 후 바구니와 여행 날짜 유지, 로그아웃 시 바구니 비우기`

### Task 7: 비로그인 미리보기를 기간대로 나누기

**Files:**
- Modify: `services/generateItinerary.ts`, `services/generateItinerary.test.ts`
- Modify: `screens/ItineraryResultScreen.tsx:647` (호출부)

**Interfaces:**
- Produces: `generateItinerary({ selectedIds, priorities, totalDays }: { selectedIds: string[]; priorities: Record<string, Priority>; totalDays: number }): Itinerary` — 우선순위 정렬은 그대로, `perDay = ceil(n / totalDays)`개씩 앞에서부터 1일차, 2일차…에 배치. 하루 안 시각 규칙(10:00부터 2시간 간격)은 그대로. 반환 `totalDays`는 입력값(최소 1).
- 호출부: `totalDays: (tripDate?.nights ?? 0) + 1`

- [ ] **Step 1: 실패하는 테스트**
  - `totalDays 1이면 모든 스탑이 1일차`: 5개 → 전부 `day 1`, 반환 `totalDays 1`
  - `totalDays 3이면 7개를 3·3·1로 나눈다`
  - 기존 "2일로 반반 나눈다" 테스트는 `totalDays: 2`를 넘기도록 고쳐서 유지
- [ ] **Step 2: 실패 확인** — `bun run test:run services/generateItinerary.test.ts` → FAIL
- [ ] **Step 3: 구현**
- [ ] **Step 4: 통과 확인** — PASS
- [ ] **Step 5: 커밋** — `fix: 비로그인 일정 미리보기가 고른 기간대로 나뉘게 수정`

### Task 8: 홈 섹션을 탐색 탭으로 옮기기

홈을 조건 화면으로 바꾸기 전에, 살릴 섹션을 먼저 옮긴다(이 단계에서는 홈에도 그대로 남아 있음).

**Files:**
- Create: `components/molecules/ExploreShowcase.tsx` — `HomeContent.tsx`의 "어디부터 둘러볼까요?" 지역 카드, FOR YOU 추천, 최근에 본 섹션의 JSX·styled 컴포넌트를 그대로 옮겨 하나의 컴포넌트로 만든다. 모양은 바꾸지 않는다.
- Modify: `screens/ContentExploreScreen.tsx` — 목록 위에 `ExploreShowcase`를 렌더, 헤더에 찜 진입 버튼(홈 헤더의 찜 버튼과 같은 아이콘·스타일).
- Modify: `navigation/MainTabNavigator.tsx` `ExploreTabScreen` — 필요한 props 전달(`HomeTabScreen`이 지금 넘기는 값과 같은 출처).

**Interfaces:**
- Produces: `ExploreShowcase` props = `HomeContent`에서 해당 섹션이 쓰던 props 그대로(`selectedRegions`, `selectedIds`, `favoriteIds`, `recentlyViewedIds`, `onSelectRegion`, `onToggle`, `onToggleFavorite`, `onPressDetail`).
- "저장한 여행"과 로그인 바는 옮기지 않는다("내 정보" 탭에 이미 있음).

- [ ] **Step 1:** 컴포넌트 추출·탐색 탭 연결.
- [ ] **Step 2: 확인** — `bun run lint` 통과. `bun run start`로 앱을 열어 탐색 탭에 지역 카드·FOR YOU·최근에 본·찜 버튼이 보이고 동작하는지 확인.
- [ ] **Step 3: 커밋** — `refactor: 홈의 지역 카드·추천·최근 본 섹션을 탐색 탭으로 이동`

### Task 9: 홈 = 조건 입력, "추천받기"

**Files:**
- Modify: `screens/HomeContent.tsx` — 조건 입력 화면으로 다시 쓴다. Task 8에서 옮긴 섹션과 MY TRIP·로그인 바·찜 버튼을 제거한다.
- Create: `hooks/useRecommendBasket.ts`
- Modify: `navigation/MainTabNavigator.tsx` `HomeTabScreen`
- Modify: `screens/ProfileContent.tsx:609` — 문구 `"온보딩에서 고른 취향이에요. AI 추천에 반영됩니다."` → `"고른 취향은 홈의 장소 추천과 AI 일정에 반영돼요."`

**Interfaces:**
- Consumes: `fetchRecommendations`, `RecommendedContent` (Task 4), `recommendationNeeded`, `addItems`, `setRecommendationReasons` (Task 5), 기존 `handleSelectRegion`, `handleChangeTripDate`, `setCompanion`, `handleToggleStylePref`.
- Produces:
  - `useRecommendBasket(): { recommend: () => Promise<'ok' | 'error'>; isRecommending: boolean }` — `selectedRegions[0]`, `tripDate`, `companion`, `stylePrefs`, 현재 바구니로 `recommendationNeeded`를 계산. 0이면 바로 `'ok'`. 아니면 `fetchRecommendations({ excludeContentIds: selectedIds, size: needed, ... })` → `addItems` → reasons 저장. 예외면 `'error'`(바구니 불변).
  - `HomeContent` props: `regionId: string | null`, `tripDate: TripDate | null`, `companion: CompanionType | null`, `stylePrefs: StylePreference[]`, `onSelectRegion(regionId)`, `onSelectDate(value: TripDate)`, `onChangeCompanion(value: CompanionType | null)`, `onToggleStylePref(pref)`, `onRecommend()`, `isRecommending: boolean`.
- 화면 구성(기존 컴포넌트 재사용): 지역 단일 선택(`REGIONS`), 날짜·기간(`TripDatePickerModal`, `DurationSelector`), 동행 칩(`COMPANIONS`, 다시 누르면 해제), 스타일 칩(`STYLE_OPTIONS`, 다중), 하단 "추천받기" 버튼(지역·날짜가 없으면 비활성). 홈 탭의 코랄 상단 헤더 스타일은 유지.
- `HomeTabScreen`: `onRecommend` → `recommend()`; `'ok'`면 `navigation.navigate('Basket')`; `'error'`면 `Alert.alert('추천을 불러오지 못했어요', '잠시 후 다시 시도해 주세요.', [{text:'직접 담기', onPress: 탐색 탭}, {text:'다시 시도', onPress: 재호출}])`.

- [ ] **Step 1:** 훅·화면·연결 구현.
- [ ] **Step 2: 확인** — `bun run lint`, `bun run test:run` 전체 통과. 앱에서: (a) 하동·1박2일·아이와 함께 → 추천받기 → 바구니 탭에 8곳 안팎, (b) 같은 조건 다시 추천받기 → 개수 그대로(추가 없음), (c) 서버를 끈 상태 → 알림과 두 버튼 동작, 바구니 그대로, (d) 지역·날짜 미선택 시 버튼 비활성.
- [ ] **Step 3: 커밋** — `feat: 홈을 여행 조건 입력과 추천받기 화면으로 변경`

### Task 10: 바구니 탭 = 추천 바구니

**Files:**
- Rename: `screens/PrioritySelectScreen.tsx` → `screens/RecommendBasketContent.tsx` (`git mv`), 컴포넌트명 `RecommendBasketContent`
- Delete: `screens/BasketContent.tsx`
- Modify: `navigation/MainTabNavigator.tsx` `BasketTabScreen` — `RootNavigator.PriorityGate`의 연결 로직을 옮겨와 `RecommendBasketContent`를 렌더. `ExploreTabScreen.onContinue` → `navigation.navigate('Basket')`.
- Modify: `navigation/RootNavigator.tsx` — `PriorityGate`, `Priority` 스택 화면 제거
- Modify: `types/navigation.ts` — `Priority` 라우트 제거
- Modify: `components/molecules/FlowStepBar.tsx` — `FLOW_STEPS = [{key:'condition',label:'조건'},{key:'recommend',label:'추천'},{key:'done',label:'완성'}]`, 주석 갱신
- Modify: `screens/ItineraryResultScreen.tsx:970` — `activeIndex={2}`
- Modify: `contexts/AppStateContext.tsx` — `handleToggleAugmentMode` 제거, `generateMode`는 상수 `'STRICT'`로(인터페이스 필드는 유지해 `ItineraryResultScreen` 호출부를 그대로 둠)

**Interfaces:**
- Consumes: `fetchRecommendations` (Task 4), `recommendationReasons` (Task 5), 기존 `removeItem`/`addItem`/`updateItemPriority`/`updateItemStayMinutes`.
- **상태는 즉시 반영(write-through)으로 바꾼다.** 지금 화면은 `priorities`·`stayMinutes`·`dayStartTimes`를 마운트 때 한 번 `useState`로 복사하고 `onContinue`에서 저장한다. 탭 화면은 계속 마운트돼 있어서, 그 뒤 추천받기·더 담기·✕·↻로 바뀐 항목이 화면에 안 보이게 된다. 그래서 세 로컬 상태를 없애고, 값은 props(컨텍스트의 `priorities`, `stayMinutesByContentId`, `dayStartTimesByDay`)에서 바로 읽으며, 바꿀 때마다 `onChangePriority(contentId, priority)`, `onChangeStayMinutes(contentId, minutes)`, `onChangeDayStartTimes(value)`를 부른다(각각 `updateItemPriority`, `updateItemStayMinutes`, `setDayStartTimesByDay`로 연결). `onContinue`는 저장 없이 `setInitialStops/ItineraryId/ItineraryTitle(undefined)` 후 `navigate('Itinerary')`만 한다.
- `RecommendBasketContent` props 변경: `initialPriorities`→`priorities`, `initialStayMinutes`→`stayMinutes`, `initialDayStartTimes`→`dayStartTimes`, `onContinue()` 인자 없음. `isAugmentMode`, `onToggleAugmentMode` 삭제. 추가: `reasons: Record<string, string>`, `onChangePriority`, `onChangeStayMinutes`, `onChangeDayStartTimes`, `onRemove(contentId: string): void`, `onReplace(content: Content): Promise<'replaced' | 'none' | 'error'>`, `onAddMore(): void`, `onSetConditions(): void`. 화면 안의 `FlowStepBar activeIndex={1}`.
- ↻의 카테고리: 화면이 이미 `useContentsByIds(selectedIds)`로 받는 `Content`를 `onReplace`에 그대로 넘긴다(`BasketItem`엔 카테고리가 없음).
- 레이아웃: 스택 헤더가 없어지므로 `ScreenContainer`의 `edges`에 `'top'`을 넣고 화면 안에 제목("내 여행 바구니")을 둔다. 하단 CTA·스크롤 여백은 `BasketContent`처럼 `TAB_BAR_TOTAL`만큼 띄운다.
- `onReplace` (BasketTabScreen에서 구현): 넘겨받은 `content.category`로 `fetchRecommendations({ size: 1, category, excludeContentIds: [...selectedIds, ...removedThisSession] })` → 결과가 있으면 기존 항목 `removeItem` 후 새 항목을 같은 `priority`로 `addItem`, `'replaced'`; 없으면 `'none'`. `removedThisSession`은 `BasketTabScreen`의 `useRef<string[]>`(✕로 뺀 id를 쌓음, 저장 안 함).

**화면:**
- 카드마다 ✕(빼기), ↻(바꾸기, 진행 중 스피너), `reasons[contentId]`가 있으면 카드 아래 한 줄(`COLORS.gray500`, 기존 보조 문구 스타일).
- 목록 아래 "+ 더 담기" → 탐색 탭.
- `'none'`이면 `Alert.alert('바꿀 만한 장소가 없어요')`, `'error'`면 `Alert.alert('잠시 후 다시 시도해 주세요')`.
- 바구니가 비었고 지역이나 날짜가 없으면: 빈 상태 + "조건 정하기" 버튼 → 홈 탭. 비었지만 조건이 있으면: "추천받기" 버튼(`useRecommendBasket`) + "직접 담기".
- AUGMENT 토글 UI·styled 컴포넌트 삭제.

- [ ] **Step 1:** 파일 이동·연결·화면 수정.
- [ ] **Step 2: 확인** — `bun run lint`, `bun run test:run` 전체(특히 `navigation/tabRoutes.test.ts`) 통과. `grep -rn "PrioritySelectScreen\|'Priority'\|BasketContent\|AugmentToggle" app --include=*.ts --include=*.tsx`(node_modules 제외) → 결과 없음. 앱에서: 바구니 탭을 빈 상태로 먼저 열어 둔 뒤 홈에서 추천받기 → 바구니 탭에 N곳이 우선순위와 함께 모두 보임(마운트된 탭 갱신 확인), 우선순위·체류시간을 바꾸고 다른 탭에 갔다 와도 유지, ✕로 빼기 → ↻ 바꾸기 시 뺀 장소가 다시 안 나옴, ↻ 결과 없음 알림, 더 담기 → 탐색에서 담고 계속 → 바구니로 복귀, 일정 만들기 → 결과 화면(단계 표시 3칸 중 3번째), 로그인 사용자 일정 생성 정상, 비로그인 1박2일 미리보기가 2일로 나뉨.
- [ ] **Step 3: 커밋** — `feat: 바구니 탭을 추천 바구니로 바꾸고 우선순위 화면 통합`

### Task 11: 제품 문서와 전체 확인

**Files:**
- Modify: `.agents/docs/product/key-usage-flow.md` — 2~7절을 새 흐름(홈 조건 → 추천 바구니 → 다듬기 → 일정)으로 고치고, "웹은 기존 흐름이며 이후 같은 구조로 개편 예정"을 한 줄 적는다.

- [ ] **Step 1:** 문서 수정.
- [ ] **Step 2: 전체 확인** — `cd server && ./gradlew test` PASS, `cd app && bun run test:run && bun run lint` PASS, `cd client && bun run test` PASS(웹 무변경 확인).
- [ ] **Step 3: 커밋** — `docs: 주요 사용 흐름을 앱 추천 바구니 흐름으로 갱신`
