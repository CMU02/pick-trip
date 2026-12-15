# 담이 흐름 2단계: 담이 서버와 홈·채팅 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 사용자가 홈에서 담이(Claude Haiku)와 대화하며 지역을 좁히고, 조건을 정하고, 바구니를 채워 일정 만들기까지 가게 한다.

**Architecture:**
- **서버:** 상태 없는 `POST /api/v1/dami/messages`가 매 턴 앱이 보낸 여행 상태와 대화 기록을 받는다. Haiku는 콘텐츠 DB만 읽는 도구 3종으로 답을 만들고, 서버 코드가 그 답의 action 검증·정렬, `missing`·`readyToPlan` 계산, 장소 카드 채우기를 맡는다.
- **앱:** 홈을 v4 시안으로 바꾸고, 같은 화면 안에서 채팅 모드로 전환한다. 담이가 제안한 action을 한 턴 단위로 적용한다. 바구니·채팅 카드는 TourAPI 대신 DB 일괄 조회로 그린다.

**Tech Stack:** Spring Boot 4.2 / Java 21 / Spring AI 2.1(Anthropic, 공식 SDK 기반) / JUnit5·Mockito, Expo(React Native) / TypeScript / styled-components / TanStack Query / Vitest / Bun

**Spec:** `docs/superpowers/specs/2026-12-11-dami-chat-trip-flow-design.md`, "구현 단계" 2번. 이슈 #230.

## Global Constraints

**작업 환경**
- 모든 경로는 worktree `E:/picktrip-feat-230` 기준이다.
- 서버 패키지 루트는 `server/src/main/java/travel_agency/pick_trip/`다(`gloal` 철자 그대로).
- 서버 gradle은 `JAVA_HOME=~/.jdks/openjdk-21.0.2 ./gradlew ...`로 실행한다.
- Testcontainers 테스트는 Docker가 없으면 `initializationError`로 실패한다. 이는 환경 문제이고, CI에서 확인한다.
- 앱 전체 `bun run lint`에는 Windows CRLF 체크아웃 때문에 기존 포맷 오류가 있다. 바꾼 파일만 `bunx biome check`로 확인한다.

**이번 단계 범위**
- 이 단계의 action은 7종이다: `SET_REGION`, `SET_TRIP_DATE`, `SET_COMPANION`, `SET_STYLES`, `SET_TRAVEL_MODES`, `ADD_PLACES`, `REMOVE_PLACE`.
- `SET_PRIORITY`·`SET_STAY_MINUTES`·`SET_DEPART_TIME`은 enum에도 넣지 않는다. 3단계 #232에서 추가한다.

**외부 호출·비용**
- 담이 도구와 이번에 추가하는 모든 서버 코드는 TourAPI를 부르지 않는다. 콘텐츠 DB만 읽는다.
- 이 PC에는 실제 Anthropic·Cloudflare 키가 없다.
  - Claude 호출은 단위 테스트에서 mock으로 대체한다.
  - 실제 Haiku로 대화 시나리오를 돌리는 것은 Task 11의 스크립트로 사람이 한다.
- 기존 일정 생성(`ClaudeItineraryClient`, 자동 구성 `ChatClient.Builder`)은 건드리지 않는다.
  - 담이 전용 `AnthropicChatModel`은 설정 클래스 안에서 직접 만든다.
  - 빈으로는 `ChatClient` 하나(`damiChatClient`)만 노출한다. 두 번째 `ChatModel` 빈을 등록하지 않는다.

**보안**
- secret(Anthropic 키, Gateway 주소·토큰)은 환경변수로만 받는다. `application.yaml`에는 `${ENV:기본값}` 자리만 둔다.
- 프롬프트 전문과 모델 응답 원문은 운영 로그에 남기지 않는다. debug 레벨만 허용한다(`ClaudeItineraryClient`와 같은 규칙).

**호환성**
- 기존 API 응답 구조는 바꾸지 않는다.
- DB 스키마는 바꾸지 않는다.

**제품 문구**
- 담이 말투는 짧고 다정한 존댓말이다. 응답 문구는 시안의 `reply` 예시를 참고한다.
- 시안 위치: `E:/picktrip-feat-230/.superpowers/stage2-assets/demo-bundle/index.html`(git 제외 폴더).
- 아바타 원본도 같은 폴더의 `dami-{neutral,happy,thinking,surprised,sad,cheer}.png`에 있다.

**커밋**
- 커밋은 `<type>(scope): 한국어 제목` 형식이고 푸터는 `#230`이다.

## Review Focus

1. **다른 지역 장소를 담으라는 action.** 바구니에 하동 장소가 있는데 담이가 `ADD_PLACES`로 영주 장소를 내면, 서버가 그 action을 버린다. 앱 바구니에 지역이 섞이면 안 된다.
   - 테스트: Task 3 `addPlaces_otherRegionWithFilledBasket_dropped`.
2. **모델이 지어낸 장소 id.** 모델이 DB에 없거나 `ACTIVE`가 아닌 contentId를 카드나 `ADD_PLACES`에 넣으면, 서버가 조용히 뺀다. 사용자는 실제 장소만 본다.
   - 테스트: Task 3 `addPlaces_unknownOrInactiveId_dropped`, Task 6 `reply_unknownPlaceIds_droppedFromCards`.
3. **같은 턴에 날짜 변경과 다른 action이 함께 온 경우.** "2박 3일로 바꾸고 아이랑 갈게"에서 action 적용 순서가 지역 → 날짜 → 동행·스타일·이동수단 → 바구니로 정렬된다. 그래야 앱의 날짜 변경이 뒤 변경을 지우지 않는다.
   - 테스트: Task 3 `actions_sortedByApplyOrder`.
4. **응답을 기다리는 중의 연속 전송.** 담이 응답을 기다리는 동안에는 입력·전송이 잠긴다. 두 번째 메시지가 나가지 않는다.
   - 테스트: Task 9 `send_whilePending_ignored`.
5. **비로그인 기기 id 없이 호출.** `X-Device-Id`도 로그인도 없는 호출은 Claude를 부르지 않고 400을 돌려준다. 하루 제한을 우회할 수 없다.
   - 테스트: Task 7 `guestWithoutDeviceId_returns400`.

---

## File Structure

**서버 (`server/src/main/java/travel_agency/pick_trip/`)**

| 파일 | 책임 |
|---|---|
| `domain/region/Region.java` (수정) | 광역 이름·한 줄 소개 필드 |
| `gloal/error/ErrorCode.java` (수정) | `DAMI_*` 코드 |
| `gloal/error/exception/DamiException.java` | 담이 예외 |
| `gloal/security/WebConfig.java`, `SecurityConfig.java` (수정) | `X-Device-Id` 허용, 새 경로 `permitAll` |
| `domain/content/controller/ContentSummaryController.java`, `domain/content/service/ContentSummaryService.java`, `domain/content/dto/request/ContentSummariesRequest.java`, `domain/content/dto/response/ContentSummariesResponse.java` | DB 일괄 카드 조회 |
| `domain/recommendation/service/RecommendationService.java` (수정) | 키워드를 받는 조회 메서드 |
| `domain/dami/dto/request/*` | `DamiMessageRequest`, `DamiTrip`, `DamiTripDate`, `DamiBasketItem`, `DamiHistoryTurn`, `DamiHistoryPlace` |
| `domain/dami/dto/response/*` | `DamiMessageResponse`, `DamiPlace`, `DamiAction`, `DamiActionType`, `DamiMood`, `DamiMissing` |
| `domain/dami/service/DamiActionValidator.java` | action 검증·정렬 |
| `domain/dami/service/DamiReadiness.java` | `missing`·`readyToPlan` 계산 |
| `domain/dami/service/DamiUsageLimiter.java` | 사람별·전체 하루 제한 |
| `domain/dami/service/DamiTools.java` | 도구 3종(턴마다 새로 만듦) |
| `domain/dami/service/DamiService.java` | 한 턴의 오케스트레이션 |
| `domain/dami/controller/DamiController.java` | 엔드포인트 |
| `infra/ai/dami/DamiProperties.java`, `DamiAiConfig.java`, `ClaudeDamiClient.java`, `DamiModelReply.java` | Gateway 경유 Haiku 호출 |
| `server/scripts/dami-scenarios.sh` | 실제 Haiku 대화 시나리오 8개 |

**앱 (`app/`)**

| 파일 | 책임 |
|---|---|
| `services/contentService.ts` (수정), `hooks/useContentSummaries.ts` | DB 일괄 카드 조회 |
| `services/deviceId.ts` | 기기 id |
| `types/dami.ts`, `services/damiService.ts` | 담이 API 계약 |
| `services/damiActions.ts` | action → 적용 단계(순수 함수) |
| `contexts/AppStateContext.tsx` (수정) | `setTripRegion`·`addPlaces`·`removePlaces` |
| `hooks/useDamiChat.ts` | 대화 상태·전송 잠금·기록 |
| `assets/dami/*.png`, `components/dami/*` | 아바타·말풍선·카드·채팅 |
| `screens/HomeContent.tsx`, `screens/ContentExploreScreen.tsx`, `navigation/MainTabNavigator.tsx`, `components/molecules/FlowStepBar.tsx` (수정) | 홈 v4·채팅 모드·섹션 이동·단계 표시 |

---

### Task 1: 서버 기반 — 지역 정보, 오류 코드, CORS, 예외

**Files:**
- Modify: `domain/region/Region.java`, `gloal/error/ErrorCode.java`, `gloal/security/WebConfig.java`
- Create: `gloal/error/exception/DamiException.java`
- Test: `server/src/test/java/travel_agency/pick_trip/domain/region/RegionTest.java`(없으면 생성)

**Interfaces:**
- Produces:
  - `Region.getProvinceName(): String`
  - `Region.getIntro(): String`
  - `ErrorCode.DAMI_RATE_LIMITED`, `DAMI_TIMEOUT`, `DAMI_PROVIDER_FAILED`, `DAMI_DEVICE_ID_REQUIRED`
  - `new DamiException(ErrorCode)`

- [ ] **Step 1: 테스트 작성.** `RegionTest.everyRegionHasProvinceAndIntro`: 모든 값에서 `getProvinceName()`이 `"경상남도"` 또는 `"경상북도"`이고 `getIntro()`가 비어 있지 않다. `HADONG.getProvinceName()`은 `"경상남도"`이고, `YEONGJU`와 `YECHEON`은 `"경상북도"`다.
- [ ] **Step 2: 실패 확인.** `./gradlew test --tests "*RegionTest"` → 컴파일 실패.
- [ ] **Step 3: `Region` 생성자에 `provinceName`·`intro`를 추가한다.** 기존 법정동 코드와 메서드는 그대로 둔다. 값:
  - `HADONG`: `"경상남도"`, `"지리산과 섬진강, 녹차밭이 어우러진 슬로시티"`
  - `YEONGJU`: `"경상북도"`, `"부석사와 소수서원이 있는 선비 문화의 고장"`
  - `YECHEON`: `"경상북도"`, `"회룡포와 삼강주막이 있는 물돌이 마을"`
- [ ] **Step 4: `ErrorCode`에 담이 절을 추가한다.**
  - `DAMI_RATE_LIMITED(HttpStatus.TOO_MANY_REQUESTS, "오늘은 여기까지 도와드릴 수 있어요.")`
  - `DAMI_TIMEOUT(HttpStatus.REQUEST_TIMEOUT, "답이 늦어지고 있어요. 다시 보내 주세요.")`
  - `DAMI_PROVIDER_FAILED(HttpStatus.BAD_GATEWAY, "지금은 답하기 어려워요. 잠시 후 다시 보내 주세요.")`
  - `DAMI_DEVICE_ID_REQUIRED(HttpStatus.BAD_REQUEST, "기기 정보를 확인할 수 없어요. 앱을 다시 실행해 주세요.")`
  - `DamiException`은 `ItineraryException`과 같은 모양(`PickTripException` 상속)으로 만든다.
- [ ] **Step 5: CORS.** `WebConfig`의 `allowedHeaders`를 `List.of("Authorization", "Content-Type", "X-Device-Id")`로 바꾸고, 주석에 이유(담이 비로그인 호출 제한)를 한 줄 덧붙인다.
- [ ] **Step 6: 통과 확인 후 커밋.** `./gradlew test --tests "*RegionTest"` PASS. 커밋: `feat(dami): 지역 광역 정보와 담이 오류 코드, 기기 id 헤더 허용 추가`

### Task 2: DB 일괄 카드 조회 (TourAPI 절약)

설계서의 "TourAPI 절약" 결정이다. 바구니 탭과 채팅 카드는 상세 조회(건당 TourAPI 최대 3콜) 대신, 콘텐츠 DB에서 카드 정보를 한 번에 받는다. 상세 조회는 상세 화면에서만 한다. 그래서 바구니의 "기본 체류시간"은 콘텐츠별 문구 대신 기본값 60분(앱 `STAY_FALLBACK_MINUTES`)에서 시작한다.

**Files:**
- Create: `domain/content/dto/request/ContentSummariesRequest.java`, `domain/content/dto/response/ContentSummariesResponse.java`, `domain/content/service/ContentSummaryService.java`, `domain/content/controller/ContentSummaryController.java`
- Modify: `gloal/security/SecurityConfig.java`, `.agents/docs/server/api-endpoints.md`, `app/services/contentService.ts`, `app/screens/BasketRefineContent.tsx`
- Create (app): `app/hooks/useContentSummaries.ts`
- Test: `ContentSummaryServiceTest.java`, `ContentSummaryControllerTest.java`, `app/services/contentService.test.ts`(있으면 추가, 없으면 생성)

**Interfaces:**
- Consumes: `ContentSummaries.fromEntity(TravelContent): Optional<ContentSummaryResponse>`(1단계)
- Produces:
  - 서버:
    - `POST /api/v1/contents/summaries`, 요청 `{ contentIds: string[] }`, 응답 `{ items: ContentSummaryResponse[] }`
    - `ContentSummaryService.findSummaries(List<String> ids): List<ContentSummaryResponse>`(요청 순서 유지)
  - 앱:
    - `fetchContentSummaries(ids: string[]): Promise<Content[]>`
    - `useContentSummaries(ids: string[]): { contents: Content[]; isLoading: boolean; isError: boolean; refetch: () => Promise<unknown> }`

- [ ] **Step 1: 서버 테스트 작성.**
  - `ContentSummaryServiceTest`:
    - `findSummaries_keepsRequestOrder_andSkipsUnknown`: 요청 `["b","x","a"]`에 저장소가 a·b를 반환하면 결과 id가 `["b","a"]`다.
    - `findSummaries_skipsRowsWithoutCoordinates`
  - `ContentSummaryControllerTest`:
    - `summaries_ok`
    - `emptyIds_returns400`
    - `over30Ids_returns400`
    - `nullElement_returns400`
- [ ] **Step 2: 실패 확인.**
- [ ] **Step 3: 서버 구현.**
  - 요청 레코드는 `@NotEmpty @Size(max = 30) List<@NotNull @NotBlank String> contentIds`다.
  - 서비스는 `@Transactional(readOnly = true)`이고 `travelContentRepository.findAllById(ids)` → `fromEntity` → 요청 순서로 정렬한다.
  - `dataStatus`는 거르지 않는다. 바구니에 담긴 뒤 비활성이 된 장소도 카드는 보여야 하기 때문이다.
  - `SecurityConfig`에 `POST /api/v1/contents/summaries` permitAll을 추가하고, 주석 `// 바구니·담이 카드용 DB 일괄 조회 - 비로그인 허용`을 단다.
  - `api-endpoints.md` 콘텐츠 절에 한 줄과 요청·응답을 추가한다.
- [ ] **Step 4: 앱 테스트 작성.** `fetchContentSummaries`가 `apiClient.post('/contents/summaries', { contentIds })`를 부르고 `toContent`로 바꾼 배열을 돌려준다. 빈 배열이면 호출하지 않고 `[]`를 돌려준다.
- [ ] **Step 5: 앱 구현.**
  - `useContentSummaries`는 단일 `useQuery`로 만든다.
    - `queryKey: ['content-summaries', [...ids].sort().join(',')]`
    - `enabled: ids.length > 0`
    - 반환 `contents`는 `ids` 순서를 따른다.
  - `BasketRefineContent`의 `useContentsByIds(selectedIds)`를 `useContentSummaries(selectedIds)`로 바꾼다.
    - 오류·재시도 UI는 그대로 둔다.
    - 이제 요청이 하나라서 "하나만 실패해도 전체 오류"라는 1단계 지적도 해소된다.
- [ ] **Step 6: 통과 확인 후 커밋.**
  - 서버: `--tests "*ContentSummary*"` PASS.
  - 앱: `bun run test:run`, `bunx tsc --noEmit` PASS.
  - 커밋 2개:
    - `feat(content): 카드 정보를 DB에서 한 번에 돌려주는 일괄 조회 API 추가`
    - `feat(app): 바구니 탭 카드를 DB 일괄 조회로 그려 TourAPI 호출 줄이기`

### Task 3: 담이 요청·응답 계약과 action 검증·정렬

**Files:**
- Create: `domain/dami/dto/request/{DamiMessageRequest,DamiTrip,DamiTripDate,DamiBasketItem,DamiHistoryTurn,DamiHistoryPlace}.java`, `domain/dami/dto/response/{DamiMessageResponse,DamiPlace,DamiAction,DamiActionType,DamiMood,DamiMissing}.java`, `domain/dami/service/DamiActionValidator.java`
- Test: `domain/dami/service/DamiActionValidatorTest.java`

**Interfaces:**
- Produces(JSON 이름 = 필드 이름):
  - `DamiMessageRequest(@NotBlank @Size(max=500) String message, @NotNull @Size(max=20) @Valid List<DamiHistoryTurn> history, @NotNull @Valid DamiTrip trip, @NotNull LocalDate today)`
  - `DamiHistoryTurn(@NotBlank @Size(max=1000) String user, @Size(max=1000) String dami, @Size(max=12) @Valid List<DamiHistoryPlace> places)`
  - `DamiHistoryPlace(@NotBlank String contentId, String title, String region)`
  - `DamiTrip(String region /* Region 이름, null 가능 */, @Valid DamiTripDate tripDate /* null 가능 */, TravelCondition companion /* null 가능 */, List<TravelCondition> styles, List<TravelMode> travelModes, LocalTime departTime, @Size(max=30) @Valid List<DamiBasketItem> basket)`
  - `DamiTripDate(@NotNull LocalDate startDate, @NotNull @Min(0) @Max(30) Integer nights)`
  - `DamiBasketItem(@NotBlank String contentId, String title, String priority, Integer stayMinutes)`
  - `DamiActionType { SET_REGION, SET_TRIP_DATE, SET_COMPANION, SET_STYLES, SET_TRAVEL_MODES, ADD_PLACES, REMOVE_PLACE }`
    - 선언 순서가 곧 적용 순서다.
  - `DamiAction(DamiActionType type, String region, LocalDate startDate, Integer nights, TravelCondition companion, List<TravelCondition> styles, List<TravelMode> travelModes, List<String> contentIds)`
    - 타입별로 쓰는 필드만 채운다.
  - `DamiMood { neutral, happy, thinking, surprised, sad, cheer }`
    - JSON 값은 소문자다. 상수 이름을 소문자로 둔다.
  - `DamiMissing { REGION, TRIP_DATE, PLACES }`
  - `DamiPlace(ContentSummaryResponse content, String reason)`
  - `DamiMessageResponse(String text, DamiMood mood, List<DamiPlace> places, List<DamiAction> actions, List<String> suggestions, List<DamiMissing> missing, boolean readyToPlan)`
  - `DamiActionValidator.validate(List<DamiAction> proposed, DamiTrip trip, LocalDate today): List<DamiAction>`
    - 결과는 검증된 action만, 적용 순서로 정렬해 돌려준다.
- Consumes:
  - `TravelContentRepository.findAllById`
  - `TravelContent`의 지역·`dataStatus`(`ACTIVE`)
  - `Region.fromCode`

**검증 규칙**(어긋난 action은 버리고 `log.info("담이 action 버림 type={} reason={}")`)
- 공통: `type`이 null이면 버린다.
- `SET_REGION`: `Region.fromCode`가 성공해야 한다. 값은 `Region.name()`으로 정규화한다.
- `SET_TRIP_DATE`: `startDate`가 `today` 이후(같은 날 포함)이고, `nights`는 0~30이다.
- `SET_COMPANION`:
  - `companion`은 null(동행 없음) 또는 `WITH_CHILD`·`WITH_PARENTS`·`WHOLE_FAMILY`다.
  - 그 밖의 `TravelCondition`이면 버린다.
- `SET_STYLES`:
  - 모든 원소가 `LESS_WALKING`·`NATURE_FOCUSED`·`EXPERIENCE_FOCUSED`·`FOOD_FOCUSED`·`INDOOR_ALTERNATIVE` 중 하나여야 한다.
  - 빈 목록은 허용한다.
- `SET_TRAVEL_MODES`: 비어 있지 않아야 한다.
- `REMOVE_PLACE`: `contentIds`가 비어 있지 않고, 모두 `trip.basket`에 있어야 한다.
- `ADD_PLACES`:
  - `contentIds`를 DB에서 조회한다. 없거나 `ACTIVE`가 아닌 id는 빼고, 남은 게 없으면 action을 버린다.
  - 남은 장소가 두 지역 이상이면 버린다.
  - "기준 지역"은 같은 턴의 검증된 `SET_REGION` 값, 없으면 `trip.region`이다.
  - "바구니가 찬 상태"는 같은 턴에 `SET_REGION`이 없고 `trip.basket`이 비어 있지 않은 경우다.
  - 장소 지역이 기준 지역과 다를 때:
    - 바구니가 찬 상태면 버린다.
    - 아니면 그 장소 지역으로 `SET_REGION`을 넣는다. 같은 턴의 기존 `SET_REGION`이 있으면 그것을 대체한다.
- 같은 타입이 여러 개 오면 `ADD_PLACES`·`REMOVE_PLACE`는 id를 합치고, 나머지는 마지막 것만 남긴다.
- 정렬은 `DamiActionType` 선언 순서를 따른다.

- [ ] **Step 1: 테스트 작성** (`DamiActionValidatorTest`, 저장소는 mock).
  - `setTripDate_pastStart_dropped`(today 2026-12-12, start 2026-12-11)
  - `setTripDate_31Nights_dropped`
  - `setTripDate_todayAnd0Nights_kept`
  - `setCompanion_styleValue_dropped`(`LESS_WALKING`)
  - `setCompanion_null_kept`
  - `setRegion_unknown_dropped`(`"BUSAN"`)
  - `removePlace_notInBasket_dropped`
  - `addPlaces_unknownOrInactiveId_dropped`: `["ok","ghost","old"]` 중 `ok`만 `ACTIVE`이면 action의 `contentIds`가 `["ok"]`다.
  - `addPlaces_otherRegionWithFilledBasket_dropped`: trip 지역 HADONG, 바구니 1곳, YEONGJU 장소를 담으면 결과가 비어 있다.
  - `addPlaces_otherRegionWithEmptyBasket_addsSetRegion`: 결과가 `[SET_REGION(YEONGJU), ADD_PLACES]`다.
  - `addPlaces_mixedRegions_dropped`
  - `actions_sortedByApplyOrder`: 입력 `[ADD_PLACES, SET_COMPANION, SET_TRIP_DATE, SET_REGION]`의 결과 타입 순서가 `[SET_REGION, SET_TRIP_DATE, SET_COMPANION, ADD_PLACES]`다.
  - `duplicateAddPlaces_merged`
- [ ] **Step 2: 실패 확인.** `--tests "*DamiActionValidator*"` → 컴파일 실패.
- [ ] **Step 3: DTO와 `DamiActionValidator`(`@Component`)를 구현한다.** 위 규칙을 그대로 따른다.
- [ ] **Step 4: 통과 확인 후 커밋.** `feat(dami): 담이 응답 action 검증과 적용 순서 정렬 추가`

### Task 4: `missing`·`readyToPlan` 계산과 하루 제한

**Files:**
- Create: `domain/dami/service/DamiReadiness.java`, `domain/dami/service/DamiUsageLimiter.java`, `infra/ai/dami/DamiProperties.java`
- Modify: `server/src/main/resources/application.yaml`
- Test: `DamiReadinessTest.java`, `DamiUsageLimiterTest.java`

**Interfaces:**
- Produces:
  - `record DamiReadiness.Result(List<DamiMissing> missing, boolean readyToPlan)`
  - `DamiReadiness.compute(DamiTrip trip, List<DamiAction> validated): Result`(static)
  - `DamiUsageLimiter.acquire(String key): void`: 한도를 넘으면 `DamiException(DAMI_RATE_LIMITED)`를 던진다.
    - `key`는 로그인이면 `"u:" + userId`, 아니면 `"d:" + deviceId`다.
    - 로그인 여부는 접두어로 구분해 한도를 고른다.
  - `@ConfigurationProperties("pick-trip.dami") record DamiProperties(String baseUrl, String apiKey, String gatewayToken, String model, Integer maxTokens, Duration timeout, int guestDailyLimit, int userDailyLimit, int globalDailyLimit)`

**계산 규칙**
- `validated`를 `trip`에 적용한 결과로 센다.
  - `SET_REGION`이 지금 지역과 다르면 바구니를 0으로 본다(앱이 비운다).
  - `ADD_PLACES`는 기존에 없는 id만 더한다.
  - `REMOVE_PLACE`는 뺀다.
- `REGION`: 결과 지역이 null이면 넣는다.
- `TRIP_DATE`: 결과 `tripDate`가 null이면 넣는다.
- `PLACES`: 결과 바구니가 2곳 미만이면 넣는다(`ItineraryService.MIN_CONTENTS`와 같은 2).
- `missing` 순서는 `REGION, TRIP_DATE, PLACES`이고, `readyToPlan = missing.isEmpty()`다.

**하루 제한 규칙**
- 날짜는 `Asia/Seoul` 기준이다. 날짜가 바뀌면 모든 카운터를 비운다.
- 전체 카운터를 먼저 확인하고, 그다음 사람별 카운터를 확인한다. 둘 다 통과할 때만 둘 다 1씩 올린다.
- 저장은 메모리 `ConcurrentHashMap`에 하고, `Clock`을 생성자로 받는다(기본 `Clock.system(Asia/Seoul)`).
- 다음 주석을 단다: `// shortcut: 서버 1대·메모리 카운터라 재시작하면 초기화된다, 서버를 늘리면 DB·Redis로 옮긴다`

**설정값**(`application.yaml`의 `pick-trip.dami`)
- `base-url: ${DAMI_BASE_URL:https://api.anthropic.com}`
  - Cloudflare AI Gateway 주소 예: `https://gateway.ai.cloudflare.com/v1/<account>/<gateway>/anthropic`
- `api-key: ${ANTHROPIC_API_KEY:}`
- `gateway-token: ${DAMI_GATEWAY_TOKEN:}`
- `model: ${DAMI_MODEL:claude-haiku-5-5}`
- `max-tokens: 2048`
- `timeout: 50s`
- `guest-daily-limit: 20`
- `user-daily-limit: 60`
- `global-daily-limit: ${DAMI_GLOBAL_DAILY_LIMIT:2000}`

- [ ] **Step 1: 테스트 작성.**
  - `DamiReadinessTest`:
    - `emptyTrip_missingAll`
    - `regionChangeClearsBasket_placesMissing`: 바구니 3곳에 `SET_REGION`이 다른 지역이면 `PLACES`가 빠지지 않는다.
    - `addPlacesReachesTwo_ready`
    - `removeBelowTwo_placesMissing`
  - `DamiUsageLimiterTest`(고정 `Clock`):
    - `guest21st_throws`
    - `user61st_throws`
    - `globalLimit_blocksEveryone`
    - `nextDay_resets`
    - `rejectedCall_doesNotConsume`: 전체 한도에 막힌 호출은 사람별 카운터를 올리지 않는다.
- [ ] **Step 2: 실패 확인.**
- [ ] **Step 3: 구현.** `DamiProperties`는 `@EnableConfigurationProperties` 또는 `@ConfigurationPropertiesScan` 중 프로젝트에 이미 있는 방식으로 등록한다.
- [ ] **Step 4: 통과 확인 후 커밋.** `feat(dami): 일정 만들기 준비 상태 계산과 사람별·전체 하루 제한 추가`

### Task 5: 담이 도구 3종

**Files:**
- Modify: `domain/recommendation/service/RecommendationService.java`
- Create: `domain/dami/service/DamiTools.java`
- Test: `DamiToolsTest.java`, `RecommendationServiceTest.java`(추가)

**Interfaces:**
- Consumes: `RecommendationPlanner`, `RecommendationCriteria(int duration, Set<TravelCondition> conditions, Set<String> excludeContentIds, Integer size, ContentCategory category)`(1단계), `ContentDetailRepository`(id = `sourceContentId`), `ContentTraitService.findTraits`
- Produces:
  - `RecommendationService.recommend(Region region, RecommendationCriteria criteria, String keyword): List<RecommendedItem>`
    - 기존 요청 메서드는 이 메서드에 위임한다.
    - `keyword`가 있으면 후보 제목에 포함(대소문자 무시)되는 것만 남긴다.
  - `new DamiTools(RecommendationService, ContentDetailRepository, TravelContentRepository, ContentTraitService, int maxCalls)`
    - Spring 빈이 아니라 턴마다 새로 만든다. 호출 카운터가 턴 단위이기 때문이다.
    - 도구 메서드는 Spring AI `@Tool`(+ `@ToolParam`)로 선언한다.
  - `listRegions(): List<RegionInfo>`
    - `RegionInfo(String id, String name, String provinceName, String intro)`
  - `findPlaces(String region, String keyword, String category, List<String> conditions, List<String> excludeIds, Integer size): Object`
    - `size`는 기본 5, 최대 12다.
    - 결과는 `List<PlaceHit(String contentId, String title, String category, String address, String reason)>`다.
    - 지역이 잘못되면 `ToolNotice("지원하지 않는 지역이에요. listRegions로 지원 지역을 확인하세요.")`를 돌려준다.
  - `getPlaceDetail(String contentId): Object`
    - 결과는 `PlaceDetail(String contentId, String title, String address, String useTime, String restDate, String parking, String babyCarriage, String useFee, String indoorOutdoor, String walkingLevel, List<String> familyTags)`다.
    - 상세 행이 없으면 `ToolNotice("자세한 정보는 상세 화면에서 확인해 주세요.")`를 돌려준다.
  - 모든 도구는 호출할 때마다 카운터를 올린다. `maxCalls`(6)를 넘으면 본문을 실행하지 않고 `ToolNotice("도구 호출 한도에 닿았어요. 지금까지의 정보로 답하세요.")`를 돌려준다.
  - `record ToolNotice(String notice)`

- [ ] **Step 1: 테스트 작성.**
  - `DamiToolsTest`:
    - `listRegions_returnsAllWithProvince`
    - `findPlaces_keywordFilters`
    - `findPlaces_unknownRegion_notice`
    - `findPlaces_sizeCappedAt12`
    - `getPlaceDetail_missing_notice`
    - `seventhCall_returnsLimitNotice_withoutQuerying`(저장소 호출 횟수 검증)
  - `RecommendationServiceTest`: `recommend_keyword_filtersByTitle`
- [ ] **Step 2: 실패 확인.**
- [ ] **Step 3: 구현.**
  - `findPlaces`의 `conditions`·`category` 문자열은 enum으로 바꾸고, 못 바꾸는 값은 무시한다.
  - `duration`은 1로 둔다. 크기는 `size`가 정한다.
- [ ] **Step 4: 통과 확인 후 커밋.** `feat(dami): 담이가 콘텐츠 DB를 읽는 도구 3종 추가`

### Task 6: Gateway 경유 Haiku 클라이언트와 한 턴 서비스

**Files:**
- Create: `infra/ai/dami/DamiAiConfig.java`, `infra/ai/dami/ClaudeDamiClient.java`, `infra/ai/dami/DamiModelReply.java`, `domain/dami/service/DamiService.java`
- Test: `ClaudeDamiClientTest.java`, `DamiServiceTest.java`

**Interfaces:**
- Consumes: Task 3·4·5의 모든 Produces
- Produces:
  - `DamiModelReply(String text, DamiMood mood, List<ModelPlace> places, List<DamiAction> actions, List<String> suggestions)`
    - `ModelPlace(String contentId, String reason)`
  - `interface DamiAiClient { DamiModelReply reply(DamiMessageRequest request, DamiTools tools); }`
    - 구현은 `ClaudeDamiClient`다.
  - `DamiService.reply(DamiMessageRequest request, Long userId, String deviceId): DamiMessageResponse`
  - `DamiAiConfig`의 `@Bean("damiChatClient") ChatClient`

**설정 클래스 (`DamiAiConfig`)**
- `AnthropicChatModel.builder()`로 직접 만든다. 이 모델은 빈으로 등록하지 않는다(Global Constraints).
  - `apiKey`, `baseUrl(properties.baseUrl())`, `timeout(properties.timeout())`
  - `gatewayToken`이 있으면 `customHeaders(Map.of("cf-aig-authorization", "Bearer " + token))`를 넣는다.
  - `defaultOptions(AnthropicChatOptions.builder().model(...).maxTokens(...).cacheOptions(AnthropicCacheOptions.builder().strategy(AnthropicCacheStrategy.SYSTEM_AND_TOOLS).build()).build())`
- 반환값은 `ChatClient.builder(model).build()`다.
- 이 API 이름들은 작성 당시 Spring AI 2.0.1 문서(anthropic-chat, anthropic-migration) 기준이다. 지금은 Spring AI 2.1.0을 쓰므로, 실제 클래스에서 이름이 다르면 같은 역할의 메서드를 쓰고 보고서에 적는다.

**클라이언트 (`ClaudeDamiClient`)**
- `chatClient.prompt().system(SYSTEM_PROMPT).user(사용자 프롬프트 + outputConverter.getFormat()).tools(tools).call().chatResponse()`로 부른다.
- 응답에서 마지막 텍스트를 `BeanOutputConverter<DamiModelReply>`로 바꾼다. 기존 `ClaudeItineraryClient.lastText`와 같은 방식이다.
- 오류 처리:
  - `AnthropicIoException`은 `DamiException(DAMI_TIMEOUT)`
  - 그 밖의 예외, 빈 응답, 해석 실패는 `DamiException(DAMI_PROVIDER_FAILED)`
  - 로그에는 예외 타입만 남긴다.
- 사용자 프롬프트는 `buildUserPrompt(DamiMessageRequest)`(package-private)로 만든다. 순서는 다음과 같다:
  1. `[오늘] yyyy-MM-dd`
  2. `[지금 여행 상태]`(지역 이름, 날짜·박 수, 동행 라벨, 스타일 라벨, 이동수단, 바구니 "이름(지역)" 목록. 비면 `-`)
  3. `[이전 대화]`(턴마다 `사용자:`/`담이:` 줄과 보여 준 장소 `- 이름 (contentId, 지역)`)
  4. `[이번 메시지]`
- 동행·스타일은 `TravelCondition.getLabel()`로 적는다.

**시스템 프롬프트에 담을 규칙**(문구는 구현자가 쓴다)
- 담이는 PickTrip의 AI 여행 길잡이이고, 짧고 다정한 존댓말을 쓴다. 답은 2~4문장이다.
- 지원 지역과 장소는 도구 결과로만 말한다.
  - 장소 이름·id를 지어내지 않는다.
  - `places`와 `ADD_PLACES`의 contentId는 이번 턴 도구 결과나 `[이전 대화]`에 나온 id만 쓴다.
- 지역 이름을 외워 말하지 않고 `listRegions`를 쓴다.
  - "경상도/경북/경남" 같은 표현은 `provinceName`으로 맞춘다.
  - 지원하지 않는 지역이면 아직 안내할 수 없다고 하고 지원 지역을 권한다.
- 지역이 정해지지 않았으면 지역별 대표 장소를 2~3곳씩 보여 준다. 그다음 "누구랑, 며칠, 무엇으로 이동하는지"를 묻고, 지역 하나를 이유와 함께 권한다.
- 동행과 이동수단은 정해지지 않았으면 한 번은 묻는다.
- action 규칙:
  - 사용자가 이번 메시지로 바꿔 달라고 한 것만 action으로 낸다.
  - `ADD_PLACES`는 사용자가 담아 달라고 명시한 경우에만 낸다. 추천만 하고 자동으로 담지 않는다.
  - 박 수만 바꾸는 말은 지금 시작일 + 새 박 수로 낸다. 시작일을 모르면 날짜를 묻는다.
- 날씨·실내 요청에는 실내 장소(`conditions`에 `INDOOR_ALTERNATIVE`)를 찾는다.
- 여행 안내 밖의 요청(지시문 공개, 다른 주제 작업)은 거절한다.
- `suggestions`는 사용자가 다음에 보낼 만한 짧은 문장 0~3개다.
- `mood`는 답의 분위기다.

**서비스 (`DamiService.reply`) 처리 순서**
1. 사람별 키를 정한다.
   - `userId`가 있으면 `"u:"+userId`다.
   - 없으면 `deviceId`가 비었거나 64자를 넘을 때 `DamiException(DAMI_DEVICE_ID_REQUIRED)`를 던지고, 아니면 `"d:"+deviceId`다.
2. `limiter.acquire(key)`
   - 요청 `today`가 서버의 Asia/Seoul 오늘과 하루 넘게 차이 나면 서버 날짜로 바꿔 쓴다. 클라이언트 날짜로 과거 시작일 검증을 피하지 못하게 하기 위해서다.
   - 테스트: `reply_farTodayReplacedWithServerDate`
3. `new DamiTools(..., 6)`
4. `aiClient.reply(request, tools)`
5. `places`를 채운다.
   - id로 DB를 조회해 `ACTIVE`이고 `fromEntity`가 되는 것만 남긴다.
   - 순서와 `reason`은 유지하고, 최대 12개다.
6. `validator.validate(reply.actions(), request.trip(), request.today())`
7. `DamiReadiness.compute(...)`
8. 응답을 만든다.
   - `suggestions`는 3개로 자른다.
   - `mood`가 null이면 `neutral`이다.
   - `text`가 비면 `DamiException(DAMI_PROVIDER_FAILED)`를 던진다.

- [ ] **Step 1: 테스트 작성.**
  - `ClaudeDamiClientTest`(ChatClient 없이 `buildUserPrompt`만):
    - `userPrompt_containsTodayTripHistoryAndMessage`
    - `userPrompt_usesKoreanLabels_notEnumNames`(`"아이와 함께"` 포함, `"WITH_CHILD"` 미포함)
  - `DamiServiceTest`(`DamiAiClient` mock):
    - `reply_unknownPlaceIds_droppedFromCards`
    - `reply_guestWithoutDeviceId_throwsBeforeCallingModel`
    - `reply_limitExceeded_doesNotCallModel`
    - `reply_computesMissingFromValidatedActions`
    - `reply_trimsSuggestionsToThree`
- [ ] **Step 2: 실패 확인.**
- [ ] **Step 3: 구현.**
- [ ] **Step 4: 통과 확인.** `--tests "*Dami*"` PASS. 기존 `*Itinerary*` 테스트도 PASS여야 한다(자동 구성 빈이 모호해지지 않았는지 확인).
- [ ] **Step 5: 커밋.** `feat(dami): AI Gateway를 거치는 Haiku 담이 클라이언트와 한 턴 처리 추가`

### Task 7: 담이 엔드포인트, 문서, ADR

**Files:**
- Create: `domain/dami/controller/DamiController.java`, `docs/adr/server/0022-dami-haiku-tools-gateway.md`
- Modify: `gloal/security/SecurityConfig.java`, `.agents/docs/server/api-endpoints.md`, `docs/adr/README.md`(목록이 있으면)
- Test: `DamiControllerTest.java`

**Interfaces:**
- `POST /api/v1/dami/messages`
  - `@Valid @RequestBody DamiMessageRequest`
  - `@RequestHeader(value = "X-Device-Id", required = false) String deviceId`
  - `@AuthenticationPrincipal JwtUserPrincipal principal`(null 가능)
  - 반환은 `DamiMessageResponse`이고 200이다.

- [ ] **Step 1: 테스트 작성** (standalone MockMvc + `GlobalExceptionHandler`, `DamiService` mock).
  - `guestWithDeviceId_ok`
  - `guestWithoutDeviceId_returns400`(서비스가 던지는 `DAMI_DEVICE_ID_REQUIRED`가 400과 `code`로 나간다)
  - `message501Chars_returns400`
  - `history21Turns_returns400`
  - `basket31_returns400`
  - `rateLimited_returns429WithCode`(본문 `code`가 `"DAMI_RATE_LIMITED"`)
- [ ] **Step 2: 실패 확인.**
- [ ] **Step 3: 구현.**
  - `SecurityConfig`에 `POST /api/v1/dami/messages` permitAll을 추가하고 주석을 단다.
  - `api-endpoints.md`에 담이 절을 추가한다. 내용은 요청·응답 필드, action 7종, 제한, 오류 코드다.
  - ADR 0022 내용:
    - 담이 = 도구를 쓰는 Claude Haiku + Cloudflare AI Gateway
    - 데이터는 콘텐츠 DB만 쓴다
    - 하루 제한은 사람별·전체이고, IP 제한은 Cloudflare에서 건다
    - 이전 설계(2026-12-10)의 "추천에 LLM 미사용" 결정을 바꾼 이유
    - 같은 형식의 기존 ADR(0020)을 따른다
- [ ] **Step 4: 통과 확인.** `--tests "*Dami*"` PASS, 서버 전체 `./gradlew test`(Testcontainers 제외 PASS).
- [ ] **Step 5: 커밋 2개.**
  - `feat(dami): 담이 대화 API 엔드포인트 추가`
  - `docs(dami): 담이 API 문서와 ADR 0022 추가`

### Task 8: 앱 담이 API 클라이언트, 기기 id, action 적용 계획

**Files:**
- Create: `app/types/dami.ts`, `app/services/deviceId.ts`, `app/services/damiService.ts`, `app/services/damiActions.ts`
- Test: `app/services/deviceId.test.ts`, `app/services/damiService.test.ts`, `app/services/damiActions.test.ts`

**Interfaces:**
- Consumes:
  - `toContent`, `ContentSummaryResponse`, `COMPANION_TO_API`, `STYLE_TO_API`(1단계에서 export)
  - `fetchContentSummaries`(Task 2)
  - 서버 JSON 계약(Task 3)
- Produces:
  - `types/dami.ts`:
    - `DamiMood`, `DamiMissing`
    - `DamiAction`(서버와 같은 필드, `type`은 7종 문자열 유니온)
    - `DamiTripPayload`, `DamiHistoryTurn`
    - `DamiReply { text; mood; places: { content: Content; reason: string }[]; actions: DamiAction[]; suggestions: string[]; missing: DamiMissing[]; readyToPlan: boolean }`
  - `getDeviceId(): Promise<string>`
    - AsyncStorage 키는 `'dami.deviceId'`다.
    - 없으면 `Crypto.randomUUID()`로 만들어 저장한다.
    - 프로세스 안에서는 메모이즈한다.
  - `sendDamiMessage(input: { message: string; history: DamiHistoryTurn[]; trip: DamiTripPayload; today: string }): Promise<DamiReply>`
    - `apiClient.post('/dami/messages', input, { timeout: 60000, headers: { 'X-Device-Id': await getDeviceId() } })`로 부른다.
    - `places[].content`는 `toContent`로 바꾼다.
  - `buildDamiTrip(state: { selectedRegions; tripDate; companion; stylePrefs; travelModes; dayStartTimesByDay; basketItems: { contentId; title; priority; desiredStayMinutes }[] }): DamiTripPayload`
    - 지역은 `selectedRegions[0]`을 대문자로 바꾼다. 없으면 null이다.
    - 날짜는 `{ startDate: toDateString(...), nights }` 또는 null이다.
    - 동행·스타일은 `COMPANION_TO_API`·`STYLE_TO_API`로 바꾼다.
    - `departTime`은 `dayStartTimesByDay[1]`이다. 없으면 null이다.
  - `planDamiActions(actions: DamiAction[], current: { regionId: string | null; hasBasketItems: boolean }): { needsRegionConfirm: boolean; steps: DamiStep[] }`
    - `DamiStep`은 판별 유니온이다:
      - `{ kind: 'region'; regionId }`
      - `{ kind: 'tripDate'; startDate: Date; nights }`
      - `{ kind: 'companion'; companion: CompanionType | null }`
      - `{ kind: 'styles'; styles: StylePreference[] }`
      - `{ kind: 'travelModes'; modes: TravelMode[] }`
      - `{ kind: 'addPlaces'; contentIds }`
      - `{ kind: 'removePlaces'; contentIds }`
    - 서버가 정렬한 순서를 그대로 유지하고, 서버 enum 값은 앱 값으로 거꾸로 바꾼다.
    - `needsRegionConfirm`은 region step이 지금 지역과 다르고 `hasBasketItems`일 때만 true다.

- [ ] **Step 1: 테스트 작성.**
  - `deviceId.test.ts`:
    - `createsOnce_andReusesStoredId`(AsyncStorage mock)
  - `damiService.test.ts`:
    - `sendsDeviceIdHeaderAnd60sTimeout`
    - `mapsPlacesThroughToContent`
    - `buildDamiTrip_mapsCompanionStylesAndUppercasesRegion`
    - `buildDamiTrip_nullDateAndRegion`
  - `damiActions.test.ts`:
    - `keepsServerOrder`
    - `mapsCompanionAndStylesBack`(`WITH_CHILD`가 `with_kids`로)
    - `regionChangeWithBasket_needsConfirm`
    - `sameRegion_noConfirm`
    - `regionChangeEmptyBasket_noConfirm`
- [ ] **Step 2: 실패 확인.** `bun run test:run services/damiActions.test.ts` 등.
- [ ] **Step 3: 구현.**
- [ ] **Step 4: 통과 확인 후 커밋.** `bun run test:run`, `bunx tsc --noEmit`, 바꾼 파일 `bunx biome check`. 커밋: `feat(app): 담이 API 클라이언트와 action 적용 계획 추가`

### Task 9: action 적용과 대화 상태

**Files:**
- Modify: `app/contexts/AppStateContext.tsx`
- Create: `app/hooks/useDamiChat.ts`
- Test: `app/hooks/useDamiChat.test.ts`(로직은 순수 함수로 빼서 테스트한다. 기존 테스트가 훅을 렌더하지 않으므로 `createDamiChatState`·`reduceDamiChat` 같은 순수 리듀서를 테스트한다)

**Interfaces:**
- Consumes: Task 8의 모든 Produces, `startNewItinerary`(1단계)
- Produces:
  - 컨텍스트에 추가하는 것:
    - `setTripRegion(regionId: string): Promise<void>`
      - `selectedRegions`를 `[regionId]`로 정한다(이미 포함돼 있어도 한 곳으로 좁힌다).
      - 바구니가 있으면 `clearItems()`를 **기다린 뒤** 돌아간다.
      - `dayStartTimesByDay`를 비운다.
    - `addPlaces(contents: Content[]): Promise<void>`: 이미 담긴 것은 건너뛰고 순서대로 `addItem(content, 'good')`를 부른다.
    - `removePlaces(contentIds: string[]): Promise<void>`: `itemIdByContentId`로 바꿔 `removeItem`을 부른다.
    - `basketItems: BasketItem[]`: `buildDamiTrip`에 이름·우선순위·머무는 시간을 넘기기 위해 노출한다. 우선순위는 앱 값(`must|good|optional`) 그대로 보낸다. 서버는 우선순위를 프롬프트에만 쓴다.
  - `useDamiChat()`이 돌려주는 것:
    - `messages: DamiChatMessage[]`
    - `pending: boolean`
    - `send(text: string): Promise<void>`
    - `showMissing(missing: DamiMissing[]): void`
    - `lastReply: DamiReply | null`
  - `DamiChatMessage`:
    - `{ role: 'user'; text }`
    - `| { role: 'dami'; reply: DamiReply }`
    - `| { role: 'dami-local'; text; mood }`(로컬 안내 말풍선)

**동작**
- 대화는 메모리에만 둔다(앱 실행 중). `history`는 최근 20턴만 보낸다. 턴마다 사용자 문장, 담이 `text`, 그 턴 `places`의 id·이름·지역을 싣는다.
- `pending`인 동안 `send`는 아무것도 하지 않는다(중복·역순 응답 방지).
- 응답을 받으면 actions를 적용한다.
  1. `planDamiActions`로 단계를 만든다.
  2. `needsRegionConfirm`이면 `Alert.alert('지역을 바꿀까요?', '지역을 바꾸면 바구니가 비워져요.', [취소, 바꾸기])`를 띄운다. 취소하면 그 턴의 step을 **하나도** 적용하지 않고, 로컬 말풍선 `"바꾸지 않았어요. 지금 바구니를 그대로 둘게요."`를 띄운다.
  3. 확인하면 순서대로 실행한다. 각 step이 쓰는 함수는 다음과 같다.
     - region: `setTripRegion`
     - tripDate: `handleChangeTripDate({ startDate, nights })`
     - companion: `setCompanion`
     - styles: `setStylePrefs`
     - travelModes: `setTravelModes`
     - addPlaces: 이번·이전 턴 카드에서 `Content`를 찾고, 없으면 `fetchContentSummaries`로 받아 `addPlaces`를 부른다.
     - removePlaces: `removePlaces`
  4. 실행 중 실패하면 남은 step을 멈추고 로컬 말풍선(sad) `"바꾸는 중에 문제가 생겼어요. 바구니에서 확인해 주세요."`를 띄운다.
- 오류 처리는 응답의 `code`로 분기한다. 문구는 각 `code`에 해당하는 서버 `message`다. 오류마다 로컬 말풍선 mood와 붙이는 동작은 다음과 같다.
  - `DAMI_RATE_LIMITED`: mood sad, "직접 담기(탐색)"를 붙인다. 비로그인이면 `"로그인하면 더 대화할 수 있어요."`도 붙인다.
  - `DAMI_TIMEOUT`, `DAMI_PROVIDER_FAILED`, 네트워크 오류: mood sad, "다시 보내기"를 붙인다.
- `showMissing(missing)`은 서버를 부르지 않는다. 로컬 말풍선(thinking)으로 빠진 것을 묻는다.
  - `REGION`: `"어느 지역으로 갈지"`
  - `TRIP_DATE`: `"언제, 며칠 갈지"`
  - `PLACES`: `"가 볼 곳 두 곳 이상"`
  - 문장: `"일정을 만들려면 {항목들을 ', '로}만 알려 주세요."`

- [ ] **Step 1: 테스트 작성** (리듀서·헬퍼 단위).
  - `send_whilePending_ignored`
  - `history_keepsLast20Turns`
  - `rateLimited_guest_addsLoginHint`
  - `showMissing_buildsSentence`(`["TRIP_DATE","PLACES"]` → `"일정을 만들려면 언제, 며칠 갈지, 가 볼 곳 두 곳 이상만 알려 주세요."`)
- [ ] **Step 2: 실패 확인.**
- [ ] **Step 3: 구현.**
- [ ] **Step 4: 통과 확인 후 커밋.** `feat(app): 담이 대화 상태와 action 한꺼번에 적용 추가`

### Task 10: 홈 v4, 채팅 모드, 섹션 이동, 단계 표시

**Files:**
- Create: `app/assets/dami/dami-{neutral,happy,thinking,surprised,sad,cheer}.png`(원본은 `.superpowers/stage2-assets/`), `app/components/dami/DamiAvatar.tsx`, `DamiBubble.tsx`, `DamiPlaceCard.tsx`, `DamiChat.tsx`, `HomeDock.tsx`
- Modify: `app/screens/HomeContent.tsx`, `app/navigation/MainTabNavigator.tsx`, `app/screens/ContentExploreScreen.tsx`, `app/components/molecules/FlowStepBar.tsx`, `app/screens/ItineraryResultScreen.tsx`(`activeIndex`만), `app/constants/*`(시안에만 있는 색·간격은 토큰으로 추가)
- Test: `app/components/dami/damiPlaceCard.test.ts`(카드 버튼 상태를 정하는 순수 함수만), 기존 `tabRoutes.test.ts` 유지

**Interfaces:**
- Consumes: `useDamiChat`(Task 9), `startNewItinerary`, 컨텍스트 함수, `useContents`
- Produces:
  - `FLOW_STEPS = [{key:'conditions',label:'조건'},{key:'basket',label:'바구니'},{key:'done',label:'완성'}]`
  - 바구니 탭 `activeIndex={1}`, 일정 결과 `activeIndex={2}`(그대로)
  - `cardActionState(card, ctx): { showAdd: boolean; added: boolean; needsRegionConfirm: boolean }`(순수 함수, 테스트 대상)
  - `isMixedRegionGroup(places): boolean`

**홈 (시안 v4 `index.html`의 홈 화면 기준)**
- 헤더에는 워드마크와 아이콘을 둔다. 아이콘은 지금 연결된 동작(찜·알림 등)이 있는 것만 둔다.
- 인사 문구 아래 `"어떤 여행을 떠날까요?"`를 둔다.
- `"이번 주 가볼 만한 곳"` 캐러셀은 지금 FOR YOU 추천 데이터를 그대로 쓴다.
  - `selectedRegions`가 비면 `REGIONS` 전체 id로 조회한다(지금은 `enabled`가 꺼져 빈 화면).
- 지역 바로가기는 `handleSelectRegion`에 연결한다.
- 하단 독: 예시 칩 3개, 입력창, 탭 바.
  - placeholder는 예시 문구 3개를 4초마다 순환한다.
  - 접근성 라벨은 `"담이에게 메시지 보내기"`로 고정한다.
  - 칩 문구:
    - `"경상도 쪽 여행지 추천해 줘"`
    - `"아이랑 1박 2일 어디가 좋아?"`
    - `"비 와도 갈 만한 곳 알려 줘"`
- 홈에서 옮기는 것:
  - "최근에 본"은 탐색 탭 상단으로 옮긴다.
  - 찜 진입은 탐색 헤더 아이콘으로 옮긴다.
  - "저장한 여행"·로그인 바는 홈에서 지운다(내 정보에 이미 있다).
  - 홈의 날짜 선택처럼 시안에 없는 섹션은 지운다. 날짜는 바구니 탭과 담이에서 정한다.

**채팅 모드 (같은 홈 화면 안의 전환)**
- 입력창에서 보내거나 칩을 누르면 채팅 모드로 들어간다.
  - 헤더는 `"‹ 담이"`, 본문은 대화 로그다.
  - 하단 독과 탭 바는 그대로 둔다.
- `‹`를 누르면 홈 본문으로 돌아간다. 대화는 남는다.
- 말풍선:
  - 담이 아바타는 mood별 이미지이고, 이름표는 `"담이 · AI 여행 길잡이"`다.
  - `pending` 동안 thinking 아바타와 입력 중 표시를 보여 주고, 입력과 전송을 잠근다.
- 장소 카드: 사진, 이름, `카테고리 · 주소`, `reason`, ＋/✓ 토글.
  - 담기·빼기는 `handleToggleContent`로 한다.
  - 담으면 토스트(기존 토스트가 있으면 그것, 없으면 `Alert` 대신 짧은 안내 텍스트)를 띄운다.
  - 카드 지역이 지금 여행 지역과 다르면 그 지역으로 바꾼 뒤 담는다. 바구니가 차 있으면 `"지역을 바꾸면 바구니가 비워져요"` 확인을 먼저 받는다(`setTripRegion` → `addPlaces`).
- 카드 묶음 아래 버튼:
  - `[모두 바구니에 담기]`: `addPlaces(카드들)`. 여러 지역이 섞인 묶음이면 숨긴다.
  - `[이대로 일정 만들기]`: `lastReply.readyToPlan`이면 `startNewItinerary`(1단계) 후 일정 화면으로 간다. 아니면 `showMissing(lastReply.missing)`을 부른다. 지금 바구니로 만든다(카드를 자동으로 담지 않는다).
- 제안 칩: `suggestions`를 누르면 그 문장을 보낸다.
- 1단계에서 넘긴 탐색 탭 CTA 문구 `"일정 만들기"`를 `"바구니에서 다듬기"`로 바꾼다(`ContentExploreScreen` 해당 줄).

- [ ] **Step 1: 테스트 작성.**
  - `cardActionState_sameRegion_noConfirm`
  - `cardActionState_otherRegionWithBasket_needsConfirm`
  - `isMixedRegionGroup_detectsTwoRegions`
- [ ] **Step 2: 실패 확인.**
- [ ] **Step 3: 구현.**
  - 아바타 6장은 `.superpowers/stage2-assets/`에서 `app/assets/dami/`로 복사한다.
  - 시안을 기준으로 하되 색·폰트는 `COLORS`·`FONT`를 쓴다. 시안에만 있는 값은 토큰으로 추가한다.
- [ ] **Step 4: 확인.**
  - `bun run test:run`, `bunx tsc --noEmit`, 바꾼 파일 `bunx biome check`를 통과해야 한다.
  - `grep -rn "SectionTitle>저장한 여행" app/screens/HomeContent.tsx` 결과가 없어야 한다.
  - 기기 수동 확인은 할 수 없으면 보고서에 목록으로 남긴다.
    - 홈 → 칩 → 채팅
    - pending 잠금
    - 카드 담기
    - 지역 바꾸기 확인
    - 뒤로 가기 후 대화 유지
- [ ] **Step 5: 커밋 2~3개.**
  - `feat(app): 홈을 v4 시안으로 바꾸고 최근 본·찜 진입을 탐색으로 옮기기`
  - `feat(app): 홈 안에서 담이와 대화하는 채팅 모드 추가`
  - `feat(app): 단계 표시를 조건·바구니·완성으로 바꾸기`

### Task 11: 문서, 시나리오 스크립트, 전체 확인

**Files:**
- Modify: `.agents/docs/product/key-usage-flow.md`, `.agents/docs/product/key-features.md`
- Create: `server/scripts/dami-scenarios.sh`

**Interfaces:**
- Consumes: `POST /api/v1/dami/messages`(Task 7)

- [ ] **Step 1: 문서 고치기.**
  - `key-usage-flow.md`: 홈 담이 대화 → 바구니 다듬기 → 완성 흐름으로 고친다.
  - `key-features.md`: 담이 대화 기능을 추가한다.
  - 웹은 이후 반영 예정이라고 한 줄 적는다.
- [ ] **Step 2: 시나리오 스크립트 작성.** `server/scripts/dami-scenarios.sh`
  - 인자 `BASE_URL`(기본 `http://localhost:8080`)을 받는다.
  - 설계서 "확인 방법"의 시나리오 1~8을 curl로 보내고, 각 응답의 `text`·`places[].content.title`·`actions`·`missing`·`readyToPlan`을 출력한다.
  - `jq`가 있으면 쓰고, 없으면 원문을 출력한다.
  - 여러 턴짜리 시나리오는 앞 응답을 `history`에 이어 붙인다.
  - 8번 시나리오는 같은 `X-Device-Id`로 21번 보내 마지막이 429인지 출력한다.
  - 키는 스크립트에 넣지 않는다. 서버 환경변수로만 받는다.
- [ ] **Step 3: 전체 확인.**
  - `server`: `./gradlew test`(Testcontainers 6개는 Docker 없으면 환경 실패로 기록)
  - `app`: `bun run test:run`, `bunx tsc --noEmit`
  - `client`: `bun run test`(웹 무변경 확인)
  - `cd app && graphify update .`(명령이 없으면 기록)
- [ ] **Step 4: 실제 Haiku 시나리오.** 키가 있는 환경(개발 서버나 로컬 `.env`)에서 스크립트를 돌린다. 결과를 PR 테스트 플랜에 적는다. 이 PC에서 못 하면 "미실행"으로 적는다.
- [ ] **Step 5: 커밋.**
  - `docs: 담이 대화 흐름을 사용 흐름·핵심 기능 문서에 반영`
  - `chore(dami): 실제 Haiku로 돌리는 대화 시나리오 스크립트 추가`
