# 담이 흐름 1단계: 추천 로직 + 바구니 탭 개편 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 서버에 콘텐츠 DB 기반 규칙 추천(`POST /api/v1/recommendations`)을 만들고, 앱의 우선순위 화면을 바구니 탭(다듬는 화면: ✕ 빼기·↻ 비슷한 곳으로 바꾸기·더 담기)으로 합친다.

**Architecture:** 서버는 `domain/recommendation`을 추가한다. 후보는 `travel_contents`(ACTIVE)에서 읽고, 순수 클래스 `RecommendationPlanner`가 조건·검수 특성(ADR 0021) 점수로 고른다. 앱은 `PrioritySelectScreen`을 바구니 탭 화면으로 옮기고 `Priority` 스택 라우트를 없애며, 일정 화면 진입을 공통 함수 하나로 모은다. 2단계(담이)가 이 추천 로직과 진입 함수를 그대로 쓴다.

**Tech Stack:** Spring Boot(Java 21, JUnit5, Mockito, MockMvc standalone), Expo/React Native(TypeScript, styled-components, Vitest), Bun.

**Spec:** `docs/superpowers/specs/2026-12-11-dami-chat-trip-flow-design.md` — "구현 단계" 1번. 규칙 출처: 대체된 `docs/superpowers/plans/2026-12-10-auto-recommend-flow.md` Task 1·2·6·7·10.

## Global Constraints

- 서버: 기존 API 요청·응답 구조를 바꾸지 않는다. `ContentSummaryResponse`, `TravelCondition`, `Priority`, `UpdateBasketConditionsRequest` 그대로. DB 스키마 변경 없음.
- 서버: 추천은 TourAPI를 부르지 않는다(콘텐츠 DB만). Controller에 `@Transactional` 금지, Entity 직접 반환 금지.
- 웹(`client/`)은 건드리지 않는다. 서버 `AUGMENT` 모드는 그대로 둔다(앱 토글만 제거).
- 앱: 기존 토큰(`COLORS`, `FONT`)과 컴포넌트만 쓴다. 바구니 저장 방식 그대로(기기 우선, 로그인 사용자는 일정 생성 직전 `syncBasketToServer()`).
- 추천 개수 기본값(일 수 기준): 1일 5, 2일 8, 3일 12, 4일 이상 일수×4. 한 번에 최대 50개(`RECOMMENDATION_MAX_SIZE = 50`). 앱 기간은 박 수(0=당일), 서버는 일 수(1=당일). 변환은 `nightsToApiDuration`.
- 매핑: 카테고리 앱 소문자 ↔ 서버 대문자(`toUpperCase`/`toLowerCase`), 우선순위 `MUST_VISIT`/`PREFERRED`/`OPTIONAL` ↔ `must`/`good`/`optional`.
- 커밋·브랜치: `.claude/skills/git-convention/SKILL.md`(`<type>(scope): <title>`, 브랜치 `feat/<이슈 번호>`). `main`에 커밋하지 않는다. `.claude/settings.json`, `.gitignore`, `.claude/launch.json`의 기존 미커밋 변경은 이 작업에 넣지 않는다.

## Review Focus

1. **콘텐츠 DB가 비었거나 후보가 적을 때**(수집 전 개발 DB, 작은 지역): 추천은 있는 만큼(0개 포함) 200으로 돌려준다. → Task 2 `fewerCandidatesThanTarget_returnsAll`, Task 3 `emptyDb_returnsEmptyItems`.
2. **좌표·카테고리·타입 id가 비어 있는 DB 행**: 500이 아니라 후보에서 빠진다. → Task 1 테스트 3종.
3. **↻ 바꾸기 후보가 없을 때**: 원래 장소를 그대로 두고 "바꿀 만한 장소가 없어요". → Task 2 `categoryFilter_noMatch_returnsEmpty`, Task 7 수동 확인.
4. **저장 일정을 열어 본 뒤 바구니에서 새 일정 만들기**: 예전 저장 일정을 덮어쓰지 않는다. → Task 7 `startNewItinerary` 테스트.
5. **탭 화면이 계속 마운트된 채 다른 곳에서 바구니가 바뀔 때**(탐색에서 담기, 로그인): 바구니 탭이 바로 반영한다(write-through). → Task 7 수동 확인.

---

## Task 0: 이슈와 작업 브랜치

- [ ] **Step 1:** 사용자에게 제목·본문을 보여 주고 확인받은 뒤 `.github/ISSUE_TEMPLATE/feature_request.md`로 이슈를 만든다. 제목 `[Feature] 담이 흐름 1단계: 추천 로직과 바구니 탭 개편`, 라벨 `feature`·`server`·`app`. 본문: 스펙 링크, "구현 단계" 1번 요약, 2·3단계는 별도 이슈 예정.
- [ ] **Step 2:** git-convention 스킬대로 `feat/<이슈 번호>` 브랜치를 만든다.
- [ ] **Step 3:** 문서를 첫 커밋으로 넣는다. 대체된 계획서 맨 위에 `> 대체됨 → plans/2026-12-11-dami-stage1-recommend-basket.md (스펙 2026-12-11)` 한 줄을 넣는다.

```bash
git add docs/superpowers/specs/2026-12-11-dami-chat-trip-flow-design.md docs/superpowers/specs/2026-12-10-auto-recommend-flow-design.md docs/superpowers/plans/2026-12-10-auto-recommend-flow.md docs/superpowers/plans/2026-12-11-dami-stage1-recommend-basket.md
git commit -m "docs: 담이 대화 흐름 설계와 1단계 구현 계획 추가"
```

---

## Part A — server

경로는 `server/src/main/java/travel_agency/pick_trip/` 기준, 테스트는 `server/src/test/java/travel_agency/pick_trip/` 기준. 실행: `cd server && ./gradlew test --tests "<패턴>"`.

### Task 1: DB 행 → 카드 변환 `ContentSummaries`

**Files:**
- Create: `domain/content/service/ContentSummaries.java`
- Test: `domain/content/service/ContentSummariesTest.java`

**Interfaces:**
- Produces: `public final class ContentSummaries { public static Optional<ContentSummaryResponse> fromEntity(TravelContent content) }` — 2단계 담이 도구도 쓴다.
- 매핑: `contentId`=`sourceContentId`, `title`, `contentTypeId`=`Integer.parseInt(contentTypeId)`, `address`, `firstImage`, `latitude`, `longitude`, `category`, `summary`, `indoor`=`category.isIndoor()`, `region`=`region.name()`, `visitorStats`=`null`.
- 빈 값 규칙: `latitude`·`longitude`·`category`·`contentTypeId` 중 하나라도 null이거나 `contentTypeId`가 정수가 아니면 `Optional.empty()`. 응답 DTO가 원시 타입이라서다.

- [ ] **Step 1: 실패하는 테스트** — 엔티티는 기존 테스트가 쓰는 생성 방식(빌더/팩토리)을 따른다.
  - `fullRow_mapsAllFields`: 값이 다 있는 행 → `contentId`, `contentTypeId == 12`, `region == "HADONG"`, `indoor == category.isIndoor()`
  - `nullCoordinates_isEmpty`, `nullCategory_isEmpty`, `nonNumericContentTypeId_isEmpty`(`"abc"`)
- [ ] **Step 2: 실패 확인** — `./gradlew test --tests "*ContentSummariesTest"` → 컴파일 실패
- [ ] **Step 3: 구현**
- [ ] **Step 4: 통과 확인** → PASS
- [ ] **Step 5: 커밋** — `feat(content): 콘텐츠 DB 행을 목록 카드 응답으로 바꾸는 변환 추가`

### Task 2: 추천 선별 로직 `RecommendationPlanner`

**Files:**
- Create: `domain/recommendation/service/RecommendationPlanner.java`, `domain/recommendation/service/RecommendationCriteria.java`, `domain/recommendation/dto/response/RecommendedItem.java`
- Test: `domain/recommendation/service/RecommendationPlannerTest.java`

**Interfaces:**
- Consumes: `ContentTraits(WalkingLevel walkingLevel, IndoorOutdoor indoorOutdoor, Set<FamilyTag> familyTags)` (기존)
- Produces:
  - `public record RecommendationCriteria(int duration, Set<TravelCondition> conditions, Set<String> excludeContentIds, Integer size, ContentCategory category)` — `duration`은 일 수(≥1). `conditions`·`excludeContentIds` null → 빈 집합(compact constructor).
  - `public record RecommendedItem(ContentSummaryResponse content, Priority priority, String reason)`
  - `@Component public class RecommendationPlanner { public List<RecommendedItem> plan(List<ContentSummaryResponse> candidates, Map<String, ContentTraits> traits, RecommendationCriteria criteria); static int defaultSize(int duration) }` — `traits`의 키는 `contentId`, 없는 키는 "특성 모름".

**규칙 (테스트가 고정하는 값):**
- 목표 `target = min(50, size != null ? size : defaultSize(duration))`; `defaultSize`: 1→5, 2→8, 3→12, n≥4→n*4. 결과는 `target`을 넘지 않는다.
- 제외: `excludeContentIds`, `category == FESTIVAL`, 같은 `contentId` 중복(앞의 것만).
- `criteria.category() != null`이면 그 카테고리만, 할당량 없이 점수순 상위 `target`.
- 점수(정수, 동점은 입력 순서):
  - 스타일 일치 +3: `NATURE_FOCUSED`↔`NATURE`, `EXPERIENCE_FOCUSED`↔`EXPERIENCE`, `FOOD_FOCUSED`↔`FOOD`
  - `LESS_WALKING`: `EASY` +2, `HARD` −2
  - `WITH_CHILD`: 태그에 `STROLLER_OK` 또는 `KID_FRIENDLY` +2
  - `WITH_PARENTS`: `SENIOR_FRIENDLY` 또는 `PARKING` +2, `HARD` −2
  - `WHOLE_FAMILY`: `KID_FRIENDLY` 또는 `PARKING` +2
  - `INDOOR_ALTERNATIVE`: `indoorOutdoor == INDOOR` +2. 특성이 없거나 `indoorOutdoor`가 null이면 `category.isIndoor() && category != FOOD`일 때 +2
  - 특성 키가 없으면 특성 가감점은 모두 0
- 할당량(카테고리 지정 없을 때): `foodMin = min(duration, floor(target/3))`, `indoorMin = min(duration, floor(target/3))`, `foodMax = max(foodMin, min(duration*2, ceil(target/2)))`.
  1. `FOOD`를 점수순으로 `foodMin`개 먼저. 2. `INDOOR_ALTERNATIVE`면 `CULTURE`를 점수순으로 `indoorMin`개. 3. 나머지를 점수순으로 `target`까지(FOOD는 전체 `foodMax` 이하). 4. 점수 내림차순(동점 입력 순서)으로 정렬.
- 우선순위(순위 `i`, 개수 `n`): `i < ceil(n/3)` → `MUST_VISIT`, `i < ceil(2n/3)` → `PREFERRED`, 나머지 `OPTIONAL`.
- `reason`(처음 맞는 것 하나, 가점을 받은 항목 기준): 스타일 `"{label} 여행에 맞는 곳이에요"`(예 `"자연 위주 여행에 맞는 곳이에요"`) → 아이 `"아이와 함께 가기 좋은 곳이에요"` → 부모님 `"부모님과 함께 가기 편한 곳이에요"` → 가족 `"가족이 함께 둘러보기 좋은 곳이에요"` → 걷기 `"많이 걷지 않아도 되는 곳이에요"` → 실내 `"날씨와 상관없이 갈 수 있는 실내 장소예요"` → `FOOD` `"여행 중 식사 장소로 담았어요"` → 그 외 `"이 지역에서 둘러보기 좋은 곳이에요"`.

- [ ] **Step 1: 실패하는 테스트** — 후보는 `id`·`category`만 바꾸는 헬퍼로 만든다.
  - `defaultSize_byDuration`: 5, 8, 12, 16
  - `excludesFestivalAndExcludedIds`, `fewerCandidatesThanTarget_returnsAll`(후보 3, duration 2 → 3개)
  - `natureStyle_ranksNatureFirst`: 첫 항목 NATURE, reason `"자연 위주 여행에 맞는 곳이에요"`
  - `lessWalking_easyBeatsHard`: `{LESS_WALKING}`, 같은 카테고리 A(HARD)·B(EASY) 순 입력 → B가 A보다 앞, B reason `"많이 걷지 않아도 되는 곳이에요"`
  - `withChild_kidFriendlyFirst`: `{WITH_CHILD}`, 태그 `KID_FRIENDLY`인 항목이 뒤에 있어도 첫 번째, reason `"아이와 함께 가기 좋은 곳이에요"`
  - `withParents_hardPenalized`: `{WITH_PARENTS}`, HARD 항목이 특성 없는 항목보다 뒤
  - `missingTraits_scoreZero`: 특성 맵이 비어도 예외 없이 입력 순서 유지
  - `indoorAlternative_usesTraitThenCategoryFallback`: `{INDOOR_ALTERNATIVE}`, `INDOOR` 특성의 NATURE 항목과 특성 없는 CULTURE 항목 둘 다 가점
  - `foodQuota_atLeastDurationAndAtMostTwice`: duration 2, FOOD 6 + 기타 10 → FOOD 2~4개
  - `priorityByRank`: 6개 → `[MUST,MUST,PREFERRED,PREFERRED,OPTIONAL,OPTIONAL]`
  - `categoryFilter_returnsOnlyThatCategory`, `categoryFilter_noMatch_returnsEmpty`
  - `smallSize_neverExceedsTarget`(size 1 → 1개), `targetCappedAt50`(duration 31, 후보 80 → 50)
- [ ] **Step 2: 실패 확인** — `./gradlew test --tests "*RecommendationPlannerTest"` → 컴파일 실패
- [ ] **Step 3: 구현** — 상태 없는 `@Component`.
- [ ] **Step 4: 통과 확인** → PASS
- [ ] **Step 5: 커밋** — `feat(recommendation): 조건과 검수 특성으로 추천 장소를 고르는 규칙 추가`

### Task 3: 추천 API `POST /api/v1/recommendations`

**Files:**
- Create: `domain/recommendation/dto/request/RecommendationRequest.java`, `domain/recommendation/dto/response/RecommendationResponse.java`, `domain/recommendation/service/RecommendationService.java`, `domain/recommendation/controller/RecommendationController.java`
- Modify: `gloal/security/SecurityConfig.java:68` 다음 줄
- Modify: `.agents/docs/server/api-endpoints.md` — "일정 공유" 절 앞에 "추천" 절(표 한 줄 + 요청·응답 필드 + 규칙 요약: DB 후보, 특성 점수, 개수 기본값, 최대 50)
- Test: `domain/recommendation/service/RecommendationServiceTest.java`, `domain/recommendation/controller/RecommendationControllerTest.java`(기존 `ContentControllerTest`처럼 standalone MockMvc + `GlobalExceptionHandler`)

**Interfaces:**
- Consumes: Task 1 `ContentSummaries.fromEntity`, Task 2 `RecommendationPlanner.plan`; 기존 `TravelContentRepository.findByRegionAndDataStatus(Region, DataStatus)`, `ContentTraitService.findTraits(Collection<String>)`
- Produces (JSON 계약, 앱 Task 4가 씀):
  - 요청 `RecommendationRequest(@NotNull Region region, @NotNull @Positive Integer duration, LocalDate travelDate, Set<TravelCondition> conditions, List<String> excludeContentIds, @Positive @Max(50) Integer size, ContentCategory category)` — `region`은 `"HADONG"` 같은 enum 이름. `travelDate`는 받기만 한다.
  - 응답 `RecommendationResponse(List<RecommendedItem> items)` → `{"items":[{"content":{...},"priority":"MUST_VISIT","reason":"..."}]}`
  - `RecommendationService.recommend(RecommendationRequest): RecommendationResponse` — `@Transactional(readOnly = true)`. `findByRegionAndDataStatus(region, ACTIVE)` → `fromEntity`로 변환(빈 것 버림) → 그 id들로 `findTraits` → `plan`.

- [ ] **Step 1: 실패하는 테스트**
  - Service `plansFromActiveRowsWithTraits`: repository mock이 행 3개(그중 좌표 없는 행 1개) → planner에 후보 2개가 넘어가고 `findTraits`가 그 2개 id로 불린다.
  - Service `emptyDb_returnsEmptyItems`: 행 0개 → `items` 빈 목록, 예외 없음.
  - Controller `validRequest_returns200`(`{"region":"HADONG","duration":2}` → 200, `$.items` 존재), `missingRegion_returns400`, `unknownRegion_returns400`(`"BUSAN"` — `GlobalExceptionHandler`의 `HttpMessageNotReadableException` 처리), `zeroDuration_returns400`, `size51_returns400`, `size50_returns200`.
- [ ] **Step 2: 실패 확인** — `./gradlew test --tests "*Recommendation*"` → 컴파일 실패
- [ ] **Step 3: 구현** — `@RestController @RequestMapping("/api/v1/recommendations")`, `@PostMapping`에 `@Valid @RequestBody`. `SecurityConfig`에 `.requestMatchers(HttpMethod.POST, "/api/v1/recommendations").permitAll()`(주석 `// Recommendation - 비로그인 추천 허용`). 문서 절 추가.
- [ ] **Step 4: 통과 확인** — `./gradlew test` 전체 → PASS
- [ ] **Step 5: 커밋** — `feat(recommendation): 비로그인 추천 API 추가`

---

## Part B — app

경로는 `app/` 기준. 테스트: `cd app && bun run test:run <파일>`, 린트: `bun run lint`.

### Task 4: `recommendationService`

**Files:**
- Modify: `services/contentService.ts` — `ContentSummaryResponse` interface와 `toContent`를 `export`
- Modify: `services/basketService.ts` — `COMPANION_TO_API`, `STYLE_TO_API`를 `export`
- Create: `services/recommendationService.ts`
- Test: `services/recommendationService.test.ts`(`contentService.test.ts`처럼 `vi.hoisted`로 `apiClient.post` mock)

**Interfaces:**
- Consumes: Task 3 JSON 계약
- Produces:
  ```ts
  export interface RecommendationInput {
    regionId: string;            // 'hadong' 등
    nights: number;              // 0=당일
    travelDate: string | null;   // 'YYYY-MM-DD'
    companion: CompanionType | null;
    stylePrefs: StylePreference[];
    excludeContentIds: string[];
    size?: number;
    category?: ContentCategory;
  }
  export interface RecommendedContent { content: Content; priority: Priority; reason: string }
  export async function fetchRecommendations(input: RecommendationInput): Promise<RecommendedContent[]>
  ```
- 요청 body: `{ region: regionId.toUpperCase(), duration: nightsToApiDuration(nights), travelDate, conditions: [COMPANION_TO_API[companion]?, ...stylePrefs.map(STYLE_TO_API)], excludeContentIds, size, category: category?.toUpperCase() }`(undefined 필드 생략).

- [ ] **Step 1: 실패하는 테스트**
  - 요청: `{regionId:'hadong', nights:1, companion:'with_kids', stylePrefs:['nature_focused'], excludeContentIds:['a'], travelDate:'2026-12-20'}` → `post('/recommendations', { region:'HADONG', duration:2, travelDate:'2026-12-20', conditions:['WITH_CHILD','NATURE_FOCUSED'], excludeContentIds:['a'] })`
  - `category: 'nature'` → body `category: 'NATURE'`
  - 응답 변환: `MUST_VISIT`→`'must'`, `PREFERRED`→`'good'`, `OPTIONAL`→`'optional'`, `content`는 `toContent` 결과
- [ ] **Step 2: 실패 확인** → FAIL
- [ ] **Step 3: 구현**
- [ ] **Step 4: 통과 확인** → PASS
- [ ] **Step 5: 커밋** — `feat(app): 추천 API 클라이언트 추가`

### Task 5: 로그인해도 바구니 유지, 로그아웃 때 비우기, 재시작 때 날짜 유지

**Files:**
- Modify: `services/loginTransition.ts`, `services/loginTransition.test.ts`, `navigation/RootNavigator.tsx:304`
- Modify: `utils/tripDate.ts`, `utils/tripDate.test.ts`
- Modify: `contexts/AppStateContext.tsx:307-318`(조건 복원 effect), `contexts/AppStateContext.tsx:439` `handleLogout`

로그인 때 비우기는 이슈 #91에서 넣은 것이다. 다듬은 바구니가 그 사용자의 일정 재료이므로 유지로 바꾸고, 공용 기기에서 앞 사용자 바구니가 넘어가지 않게 **로그아웃 때 항목을 비운다**(여행 조건은 유지). 세션 만료(`resetSessionState`만 부르는 곳)는 같은 사용자가 다시 로그인하는 경우라 비우지 않는다.

**Interfaces:**
- Produces:
  - `completeLogin({ setIsGuest }: { setIsGuest: (value: boolean) => void }): void` — 바구니를 비우지 않는다. 주석: "다듬은 바구니를 로그인 후에도 이어 쓴다(#91의 초기화를 되돌림). 다른 사용자로 넘어가는 경우는 로그아웃 때 비우기로 막는다."
  - `completeLogout({ logout, resetSessionState, clearItems }: { logout: () => void; resetSessionState: () => void; clearItems: () => Promise<void> }): void` (`loginTransition.ts`) — 셋 다 부르고, `clearItems` 실패는 `console.warn`만. `handleLogout`이 이것을 쓴다.
  - `handleWithdraw`도 성공 시 `clearItems()`를 부른다(실패는 `console.warn`만). 탈퇴 뒤 같은 기기의 다음 사용자에게 바구니가 넘어가지 않게 하기 위해서다.
  - `restoreStartDate(saved: string | null, today: Date): Date` (`utils/tripDate.ts`) — `saved`가 오늘(자정 기준) 이후이거나 같으면 그 날짜, 지났거나 null이면 `today`.

- [ ] **Step 1: 실패하는 테스트**
  - `loginTransition.test.ts`: `completeLogin`은 `setIsGuest(false)`만 부른다. `completeLogout`은 세 함수를 부르고, `clearItems`가 reject해도 throw하지 않는다.
  - `tripDate.test.ts`: `restoreStartDate('2026-12-20', 12-10)`→12-20, `('2026-12-01', 12-10)`→12-10, `('2026-12-10', 12-10)`→12-10, `(null, today)`→today
- [ ] **Step 2: 실패 확인** — `bun run test:run services/loginTransition.test.ts utils/tripDate.test.ts` → FAIL
- [ ] **Step 3: 구현** — `RootNavigator` 호출을 `completeLogin({ setIsGuest })`로. 복원 effect는 `startDate: restoreStartDate(conditions.travelDate, today)`, 주석을 새 규칙으로.
- [ ] **Step 4: 통과 확인** → PASS
- [ ] **Step 5: 커밋** — `fix(app): 로그인·재시작 후 바구니와 여행 날짜 유지, 로그아웃 때 바구니 비우기`

### Task 6: 비로그인 미리보기를 기간대로 나누기

**Files:**
- Modify: `services/generateItinerary.ts`, `services/generateItinerary.test.ts`, `screens/ItineraryResultScreen.tsx:390`

**Interfaces:**
- Produces: `generateItinerary({ selectedIds, priorities, totalDays }: { selectedIds: string[]; priorities: Record<string, Priority>; totalDays: number }): Itinerary` — 우선순위 정렬 그대로, `perDay = ceil(n / totalDays)`개씩 앞에서부터 1일차·2일차…. 하루 안 시각 규칙 그대로. 반환 `totalDays`는 입력값(최소 1).
- 호출부: `totalDays: (tripDate?.nights ?? 0) + 1`

- [ ] **Step 1: 실패하는 테스트** — `totalDays 1이면 모두 1일차`(5개), `totalDays 3이면 7개를 3·3·1로`, 기존 "2일로 반반" 테스트는 `totalDays: 2`를 넘기도록 고쳐 유지
- [ ] **Step 2: 실패 확인** → FAIL
- [ ] **Step 3: 구현**
- [ ] **Step 4: 통과 확인** → PASS
- [ ] **Step 5: 커밋** — `fix(app): 비로그인 일정 미리보기를 고른 기간대로 나누기`

### Task 7: 바구니 탭 = 다듬는 화면

**Files:**
- Rename: `screens/PrioritySelectScreen.tsx` → `screens/BasketRefineContent.tsx`(`git mv`), 컴포넌트 `BasketRefineContent`
- Delete: `screens/BasketContent.tsx`
- Create: `services/startNewItinerary.ts`, `services/startNewItinerary.test.ts`
- Modify: `navigation/MainTabNavigator.tsx` — `BasketTabScreen`이 `RootNavigator.PriorityGate`의 연결을 옮겨와 `BasketRefineContent` 렌더. `ExploreTabScreen.onContinue` → `navigation.navigate('Basket')`.
- Modify: `navigation/RootNavigator.tsx` — `PriorityGate`, `Priority` 스택 화면 제거
- Modify: `types/navigation.ts` — `Priority` 라우트 제거
- Modify: `components/molecules/FlowStepBar.tsx` — `FLOW_STEPS = [{key:'basket',label:'담기'},{key:'refine',label:'다듬기'},{key:'done',label:'완성'}]`
- Modify: `screens/ItineraryResultScreen.tsx:681` — `activeIndex={2}`
- Modify: `contexts/AppStateContext.tsx` — `handleToggleAugmentMode` 제거, `generateMode`는 상수 `'STRICT'`(필드는 유지해 호출부 그대로). `useBasket`의 `addItem(content: Content, priority: Priority): Promise<void>`와 `removeItem(itemId: string): Promise<void>`를 `AppStateValue`로 노출(2단계도 씀).
- Modify: `screens/ProfileContent.tsx:609` — `"온보딩에서 고른 취향이에요. AI 추천에 반영됩니다."` → `"고른 취향은 장소 추천과 AI 일정에 반영돼요."`
- Modify: `.agents/docs/product/key-usage-flow.md` — 6·7절을 "담기 → 바구니 탭에서 날짜·우선순위·체류시간 다듬기 → 일정"으로 고친다(2단계에서 담이 흐름으로 다시 씀).

**Interfaces:**
- Consumes: `fetchRecommendations` (Task 4); 컨텍스트의 `priorities`, `stayMinutesByContentId`, `dayStartTimesByDay`, `itemIdByContentId`, `updateItemPriority`, `updateItemStayMinutes`, `setDayStartTimesByDay`, `handleToggleContent`, 기존 날짜·이동수단·출발지 값.
- Produces:
  - `startNewItinerary({ setInitialStops, setInitialItineraryId, setInitialItineraryTitle, navigate }: { setInitialStops: (v: undefined) => void; setInitialItineraryId: (v: undefined) => void; setInitialItineraryTitle: (v: undefined) => void; navigate: () => void }): void` — 셋을 `undefined`로 비운 뒤 `navigate()`. 일정 화면으로 가는 모든 새 일정 진입점이 이것을 쓴다(2단계 담이 포함). 이유 주석은 지금 `PriorityGate`의 주석을 옮긴다.
  - `BasketRefineContent` props: 지금 `BasketContent`에 있던 `onPressDetail(contentId: string)`, `favoriteIds: string[]`, `onToggleFavorite(content: Content)`를 가져온다(카드 탭 → 상세, 찜 버튼). `initialPriorities`→`priorities`, `initialStayMinutes`→`stayMinutes`, `initialDayStartTimes`→`dayStartTimes`; `onContinue()` 인자 없음; `isAugmentMode`·`onToggleAugmentMode` 삭제; 추가 `onChangePriority(contentId: string, priority: Priority)`, `onChangeStayMinutes(contentId: string, minutes: number)`, `onChangeDayStartTimes(value: Record<number, string>)`, `onRemove(content: Content)`, `onReplace(content: Content): Promise<'replaced' | 'none' | 'error'>`, `onAddMore()`. 화면 안 `FlowStepBar activeIndex={1}`.
- **write-through:** 지금 화면은 우선순위·체류시간·시작 시각을 마운트 때 `useState`로 복사하고 `onContinue`에서 저장한다. 탭 화면은 계속 마운트돼 있어 이후 바뀐 바구니가 안 보이므로, 세 로컬 상태를 없애고 props에서 읽고 바꿀 때마다 콜백을 부른다(`itemIdByContentId`로 항목 id를 찾아 `updateItemPriority`/`updateItemStayMinutes`, `setDayStartTimesByDay`). `onContinue`는 `startNewItinerary`만 부른다.
- `onReplace`(`BasketTabScreen`): `fetchRecommendations({ regionId: selectedRegions[0], nights, travelDate, companion, stylePrefs, size: 1, category: content.category, excludeContentIds: [...selectedIds, ...removedThisSession] })` → 결과가 있으면 새 항목을 기존 항목과 같은 우선순위로 먼저 `addItem`하고, 그다음 기존 항목을 `removeItem`한 뒤 `'replaced'`(담기가 실패해도 장소가 사라지지 않게 하는 순서), 없으면 `'none'`, 예외면 `'error'`. `removedThisSession`은 `useRef<string[]>`(✕로 뺀 id, 저장 안 함). 지역이 없으면 ↻를 숨긴다.
- `onRemove`는 `handleToggleContent(content)`(담겨 있으면 뺌) 후 `removedThisSession`에 id 추가.

**화면:**
- 상세 조회(`useContentsByIds`)가 실패하면 지금 `BasketContent`처럼 실패 문구 + 다시 시도(`refetch`)를 보여 준다. 카드를 누르면 상세 화면.
- 체류시간 "기본" 버튼은 지금처럼 기본값 숫자를 저장한다(null 복원 아님).
- 카드마다 ✕(빼기), ↻(바꾸기, 진행 중 스피너). `'none'`이면 `Alert.alert('바꿀 만한 장소가 없어요')`, `'error'`면 `Alert.alert('잠시 후 다시 시도해 주세요')`.
- 목록 아래 "+ 더 담기" → 탐색 탭.
- 바구니가 비었으면 빈 상태 문구 + "담으러 가기" → 탐색 탭.
- 스택 헤더가 없어지므로 `ScreenContainer`의 `edges`에 `'top'`, 화면 안에 제목 "내 여행 바구니". 하단 CTA·스크롤 여백은 지금 `BasketContent`처럼 `TAB_BAR_TOTAL`만큼.
- AUGMENT 토글 UI·styled 컴포넌트 삭제.

- [ ] **Step 1: 실패하는 테스트** — `startNewItinerary.test.ts`: 세 setter가 `undefined`로 불리고 그 뒤에 `navigate`가 불린다(호출 순서 확인).
- [ ] **Step 2: 실패 확인** — `bun run test:run services/startNewItinerary.test.ts` → FAIL
- [ ] **Step 3: 구현** — 함수, 파일 이동, 연결, 화면 수정, 문구·문서.
- [ ] **Step 4: 확인**
  - `bun run lint`, `bun run test:run` 전체(특히 `navigation/tabRoutes.test.ts`) PASS
  - `grep -rn "PrioritySelectScreen\|'Priority'\|BasketContent\|handleToggleAugmentMode" app --include=*.ts --include=*.tsx`(node_modules 제외) → 결과 없음
  - 앱 수동 확인: 바구니 탭을 먼저 연 채 탐색에서 담기 → 바구니 탭에 바로 보임; 우선순위·체류시간을 바꾸고 다른 탭에 갔다 와도 유지; ✕ 뒤 ↻ 결과에 뺀 장소가 안 나옴; 후보 없는 ↻ → 알림; 저장한 여행을 연 뒤 바구니에서 일정 만들기 → 저장 시 새 일정으로 저장(예전 일정 안 바뀜); 결과 화면 단계 표시 3칸 중 3번째; 비로그인 1박 2일 미리보기가 2일로 나뉨; 로그아웃 → 바구니 비고 지역·날짜 유지.
- [ ] **Step 5: 커밋** — `feat(app): 우선순위 화면을 바구니 탭으로 합치고 빼기·바꾸기·더 담기 추가`

### Task 8: 전체 확인

- [ ] **Step 1:** `cd server && ./gradlew test` PASS, `cd app && bun run test:run && bun run lint` PASS, `cd client && bun run test` PASS(웹 무변경 확인).
- [ ] **Step 2:** 서버를 띄워 `POST /api/v1/recommendations` `{"region":"HADONG","duration":2,"conditions":["WITH_CHILD"]}` → 200, `items` 8개 이하, 축제 없음. 개발 DB가 비어 있으면 빈 `items`로 200인지 확인하고 그 사실을 PR에 적는다.
- [ ] **Step 3:** `cd app && graphify update .`(app/CLAUDE.md 규칙).
