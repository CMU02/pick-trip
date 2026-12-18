# 담이 A2UI 부품 조합 — 서버 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 담이 응답에 A2UI v1.0 `createSurface` 메시지(`a2ui` 필드)를 추가한다. 이 메시지는 담이가 고른 여행 부품을 서버가 검증하고 데이터를 채워 조립한 결과다.

**Architecture:**
- 모델(Haiku)은 느슨한 부품 목록 `ui`만 낸다.
- `DamiUiAssembler`가 부품별 통과 조건을 검사한다. 통과한 부품에 DB 데이터(장소 카드, 비교 줄)와 적용 후 여행 상태를 채워 A2UI v1.0 메시지 하나로 조립한다.
- 요청에 이 카탈로그가 있고 설정이 켜져 있을 때만 동작한다. 기존 응답 필드는 그대로다.

**Tech Stack:** Java 21, Spring Boot 4.2, Spring AI(Anthropic), Jackson 3(`tools.jackson`), JUnit 5, Mockito, AssertJ, 테스트 전용 JSON Schema 검증기(`com.networknt:json-schema-validator`)

**Spec:** `docs/superpowers/specs/2026-12-18-dami-a2ui-design.md` (이 계획은 그 문서의 "구현 단계 1. server"만 다룬다. 이슈 #265)

**작업 위치:** worktree `/Users/choehyeonjun/Project/picktrip-feat-265`, 브랜치 `feat/265-work`. 모든 경로는 저장소 루트 기준이고, Gradle 명령은 `server/`에서 돌린다.

## Global Constraints

- 기존 API 응답 구조를 바꾸지 않는다. 응답·요청에는 필드를 **추가만** 한다. `text`, `mood`, `places`, `actions`, `suggestions`, `missing`, `readyToPlan`은 지금처럼 채운다.
- A2UI 규격 버전은 `"1.0"`, 카탈로그 id는 `pick-trip:dami-travel/1`이다.
- 카탈로그 부품 이름은 다음과 같다(이 철자 그대로).
  - 담이가 고르는 7개: `PlaceCard`, `DatePicker`, `CompanionPicker`, `PlaceCompare`, `PlanPreview`, `AskDami`, `PrimaryButton`
  - 서버만 넣는 레이아웃: `Stack`
- 이벤트 이름은 고정 집합이다: `add_place`, `add_all`, `set_trip_date`, `set_companion`, `make_plan`, `ask_dami`.
- `@call`(함수 호출)은 쓰지 않는다. 데이터 참조는 `{"@path": "<JSON Pointer>"}`만 쓴다.
- 담이 도구와 마찬가지로 부품 데이터도 콘텐츠 DB만 읽는다. TourAPI를 부르지 않는다.
- 모델 원문과 프롬프트 전문은 로그에 남기지 않는다. 버린 부품은 개수와 이유 코드만 남긴다.
- server 금지 규칙을 지킨다: Controller에 `@Transactional` 금지, Entity 직접 반환 금지, DB 스키마 변경 금지.
- 커밋은 `feat/265-work`에만 한다. 커밋 메시지는 `.claude/skills/git-convention/SKILL.md` 형식을 따르고, 푸터에 `#265`를 쓴다. **AI 서명·출처 표기(`Co-Authored-By`, `Claude-Session` 등)는 넣지 않는다.** push하지 않는다.

## Review Focus

1. **모델이 형식을 어긴 `ui`**(`null`, 빈 배열, `null` 원소, 모르는 부품 이름, 빈 문자열): 답 전체가 실패하지 않고 그 부품만 빠진다. 남은 부품이 없으면 `a2ui`는 `[]`다. → Task 5 `assemble_malformedBlocks_ignored`
2. **`PlaceCompare`의 id가 실제와 맞지 않음**(DB에 없음, `ACTIVE`가 아님, 두 지역이 다름, 같은 id 두 번): 비교 부품만 버리고 나머지는 남는다. → Task 5 `assemble_placeCompare_rejectsInvalidPairs`
3. **구버전 앱 요청**(`supportedCatalogIds` 없음): 지금과 똑같이 응답하고 `a2ui`는 `[]`다. `supportedCatalogIds`가 6개 이상이면 400을 돌려준다. → Task 2 컨트롤러 테스트
4. **설정 `ui-enabled=false`인데 새 앱이 요청**: 지시문에 부품 안내가 없고 `a2ui`는 `[]`다. `suggestions`도 비우지 않는다. → Task 6 `reply_uiDisabled_noSurfaceAndSuggestionsKept`
5. **`AskDami` 질문이나 비교 이유가 규칙 밖**(줄바꿈, 30자 초과, 공백만): 그 부품만 버린다. `AskDami`가 하나도 남지 않으면 `suggestions`를 그대로 둔다. → Task 5 `assemble_askDami_rules`, Task 6 `reply_askDamiSurvives_clearsSuggestions`

---

### Task 1: 카탈로그 파일과 A2UI v1.0 적합성 테스트 기반

**Files:**
- Create: `server/src/main/resources/a2ui/dami-travel-catalog.json`
- Create: `server/src/test/resources/a2ui/v1_0/` ← 아래 원본의 `*.json` 전부 복사. 원본 폴더는 `~/Project/a2ui-labs/samples/travel-a2ui/node_modules/@a2ui/web_core/src/v1_0/schemas/`이고, `catalogs/` 하위 폴더는 빼도 된다.
- Create: `server/src/test/resources/a2ui/v1_0/NOTICE.md`(출처 `@a2ui/web_core` 0.18.x, 라이선스 Apache-2.0 명시)
- Create: `server/src/test/java/travel_agency/pick_trip/domain/dami/ui/A2uiSchemas.java`(테스트 유틸)
- Create: `server/src/test/java/travel_agency/pick_trip/domain/dami/ui/A2uiCatalogConformanceTest.java`
- Modify: `server/build.gradle`(dependencies 블록에 `testImplementation 'com.networknt:json-schema-validator:<버전>'` 추가)

**Interfaces:**
- Produces:
  - 카탈로그 파일 경로 `classpath:a2ui/dami-travel-catalog.json`
  - 테스트 유틸 `A2uiSchemas.validateCatalog(String catalogJson): List<String>`(오류 메시지 목록, 통과하면 빈 목록)
  - 테스트 유틸 `A2uiSchemas.validateMessages(String messagesJson): List<String>`(`agent_to_renderer_list.json` 기준, 우리 카탈로그를 `https://a2ui.org/specification/v1_0/catalog.json`에 등록한 상태로 검증)

- [ ] **Step 1: 검증기 버전 확인**

  Context7로 `com.networknt:json-schema-validator`의 최신 안정 버전과 두 가지 API를 확인한다. ① draft 2020-12 스키마 로드, ② URI 접두어 매핑(`https://a2ui.org/specification/v1_0/` → `classpath:a2ui/v1_0/`). 이 라이브러리는 Jackson 2(`com.fasterxml`)에 의존할 수 있다. `testImplementation`으로만 넣으면 문제없다. 검증할 JSON은 문자열로 넘긴다.

- [ ] **Step 2: 실패하는 테스트 작성**

  `A2uiCatalogConformanceTest`
  - `catalog_conformsToV1CatalogDefinition`: `classpath:a2ui/dami-travel-catalog.json`을 읽어 `A2uiSchemas.validateCatalog(json)`이 빈 목록이다.
  - `catalog_hasExactlyTheDesignedComponents`: `components`의 키 집합이 `{"Stack","PlaceCard","DatePicker","CompanionPicker","PlaceCompare","PlanPreview","AskDami","PrimaryButton"}`와 같다. `catalogId`는 `"pick-trip:dami-travel/1"`, `protocolVersion`은 `"1.0"`이다.

- [ ] **Step 3: 실패 확인**

  Run: `./gradlew test --tests '*A2uiCatalogConformanceTest'`
  Expected: FAIL(카탈로그 파일 없음)

- [ ] **Step 4: `A2uiSchemas`와 카탈로그 작성**

  `A2uiSchemas`의 검증 방식은 labs의 `samples/travel-a2ui/apps/server/tests/test_spec_conformance.py`를 따른다.
  - `test/resources/a2ui/v1_0/*.json`을 각 파일의 `$id`로 등록한다.
  - 우리 카탈로그는 `https://a2ui.org/specification/v1_0/catalog.json` 주소로 등록한다.

  카탈로그 형식은 labs `catalogs/a2ui-travel/catalog.json`을 따른다.
  - 최상위 키: `$schema`, `$id`, `catalogId`, `protocolVersion: "1.0"`, `title`, `description`, `instructions`, `components`, `$defs`
  - `$defs.anyComponent`: 8개 부품의 `oneOf` + `discriminator.propertyName: "component"`
  - `$defs.anyFunction`: `false`(함수 없음)
  - 공통 타입은 절대 주소로 참조한다(`https://a2ui.org/specification/v1_0/common_types.json#/$defs/...`).

  부품별 속성(모두 `component` const 포함):

  | 부품 | 필수 속성 | 그 밖 |
  |---|---|---|
  | `Stack` | `children`(`ChildList`) | — |
  | `PlaceCard` | `places`(`{"@path"}` 바인딩 — `DataBinding`), `addAction`, `addAllAction`, `planAction`(셋 다 `Action`) | — |
  | `DatePicker` | `startDate`, `nights`(둘 다 `DataBinding`), `action` | — |
  | `CompanionPicker` | `value`(`DataBinding`), `action` | `options`: 고정 배열 `["WITH_CHILD","WITH_PARENTS","WHOLE_FAMILY"]`(enum으로 제한) |
  | `PlaceCompare` | `placeIds`(문자열 2개 배열, `minItems`=`maxItems`=2), `facts`(`DataBinding`), `addAction` | `recommendId`(string), `reason`(string, `maxLength` 40) |
  | `PlanPreview` | `trip`(`DataBinding`) | — |
  | `AskDami` | `question`(string, `minLength` 1, `maxLength` 30), `action` | — |
  | `PrimaryButton` | `intent`(const `"MAKE_PLAN"`), `action` | — |

  `instructions`에는 설계 문서 "부품 카탈로그" 표의 용도를 부품당 한 줄씩 한국어로 적는다.

- [ ] **Step 5: 통과 확인**

  Run: `./gradlew test --tests '*A2uiCatalogConformanceTest'`
  Expected: PASS

- [ ] **Step 6: 커밋**

  `feat(dami): A2UI v1.0 여행 부품 카탈로그와 적합성 테스트 추가` + 본문(왜) + `#265`

---

### Task 2: 요청·응답·설정에 필드 추가 (하위 호환)

**Files:**
- Modify: `server/src/main/java/travel_agency/pick_trip/domain/dami/dto/request/DamiMessageRequest.java`
- Modify: `server/src/main/java/travel_agency/pick_trip/domain/dami/dto/response/DamiMessageResponse.java`
- Modify: `server/src/main/java/travel_agency/pick_trip/infra/ai/dami/DamiProperties.java`
- Modify: `server/src/main/java/travel_agency/pick_trip/domain/dami/service/DamiService.java`
  - 응답 생성자 호출만 고친다. `withServerToday`의 요청 재생성 시 `supportedCatalogIds`를 보존한다.
- Modify: `server/src/main/resources/application.yaml`(`pick-trip.dami` 아래), `server/src/test/resources/application.yaml`(`pick-trip.dami` 아래)
- Modify: `server/src/test/java/travel_agency/pick_trip/infra/ai/dami/DamiAiConfigTest.java`(생성자 인자 추가)
- Test: `server/src/test/java/travel_agency/pick_trip/domain/dami/controller/DamiControllerTest.java`

**Interfaces:**
- Produces:
  - `DamiMessageRequest(String message, List<DamiHistoryTurn> history, DamiTrip trip, LocalDate today, @Size(max = 5) List<@NotBlank @Size(max = 64) String> supportedCatalogIds)`
    - 기존 4인자 생성자 `DamiMessageRequest(message, history, trip, today)`를 남긴다. 이 생성자는 `supportedCatalogIds = null`로 위임한다.
    - 메서드 `boolean supportsCatalog(String catalogId)`(null 안전)
  - `DamiMessageResponse(..., boolean readyToPlan, List<Map<String, Object>> a2ui)`
    - 마지막 필드로 추가한다. 기존 7인자 생성자는 `a2ui = List.of()`로 위임한다.
  - `DamiProperties`의 마지막 필드 `boolean uiEnabled`. 설정 키는 `pick-trip.dami.ui-enabled`이고, 메인 yaml 값은 `${DAMI_UI_ENABLED:true}`, 테스트 yaml 값은 `true`다.

- [ ] **Step 1: 실패하는 테스트 작성**(`DamiControllerTest`)
  - `message_withoutSupportedCatalogIds_returnsEmptyA2ui`: 지금 앱이 보내는 JSON 그대로 요청하면 200이고, `$.a2ui`가 `[]`다. 기존 필드도 모두 있다.
  - `message_tooManyCatalogIds_returns400`: `supportedCatalogIds`가 6개면 400이다.

- [ ] **Step 2: 실패 확인** — Run: `./gradlew test --tests '*DamiControllerTest'` → Expected: FAIL(`a2ui` 없음, 400 아님)

- [ ] **Step 3: 위 Interfaces대로 구현**

- [ ] **Step 4: 통과 확인** — Run: `./gradlew test` → Expected: PASS(기존 담이 테스트 포함 전체)

- [ ] **Step 5: 커밋** — `feat(dami): 담이 요청에 지원 카탈로그, 응답에 a2ui 필드 추가` + `#265`

---

### Task 3: 모델 출력 `ui`와 부품 안내 지시문

**Files:**
- Modify: `server/src/main/java/travel_agency/pick_trip/infra/ai/dami/DamiModelReply.java`
- Modify: `server/src/main/java/travel_agency/pick_trip/infra/ai/dami/DamiAiClient.java`
- Modify: `server/src/main/java/travel_agency/pick_trip/infra/ai/dami/ClaudeDamiClient.java`
- Test: `server/src/test/java/travel_agency/pick_trip/infra/ai/dami/ClaudeDamiClientTest.java`

**Interfaces:**
- Produces:
  - `DamiModelReply`의 마지막 필드 `List<ModelUiBlock> ui`. 기존 5인자 생성자는 `ui = null`로 위임한다.
  - `public record ModelUiBlock(String component, List<String> contentIds, String recommendId, String reason, String question)`(`DamiModelReply`의 중첩 record)
    - 모든 필드는 문자열 그대로 받는다. 검증은 Task 5가 한다.
    - `@JsonPropertyDescription`으로 부품별 쓰는 필드를 적는다(`ModelAction`과 같은 방식).
  - `DamiAiClient`에 `default DamiModelReply reply(DamiMessageRequest request, DamiTools tools, boolean withUi)`를 추가한다. 기본 구현은 `reply(request, tools)`를 부른다. `ClaudeDamiClient`가 이 메서드를 재정의하고, 2인자 메서드는 `withUi=false`로 위임한다.
  - 패키지 공개 `static final String UI_GUIDE`와 `String systemPrompt(boolean withUi)`
    - `withUi`면 `SYSTEM_PROMPT + UI_GUIDE`, 아니면 `SYSTEM_PROMPT`를 돌려준다.

- [ ] **Step 1: 실패하는 테스트 작성**
  - `systemPrompt_withUi_appendsGuide`: `systemPrompt(true)`는 `UI_GUIDE`를 포함하고 `SYSTEM_PROMPT`로 시작한다. `systemPrompt(false)`는 `SYSTEM_PROMPT`와 같다.
  - `systemPrompt_companionAskedOnce`: `SYSTEM_PROMPT`에 "이미 물었으면 다시 묻지 않습니다"가 포함된다.
  - `parse_readsUiBlocks`: `parse("{\"text\":\"안녕\",\"ui\":[{\"component\":\"DatePicker\"},{\"component\":\"AskDami\",\"question\":\"1박이면 충분해?\"},{\"component\":\"Nope\"}]}")`가 블록 3개를 순서대로 돌려준다. 모르는 이름도 문자열로 남는다.
  - `parse_withoutUi_isNull`: `ui` 키가 없으면 `reply.ui()`는 `null`이다.

- [ ] **Step 2: 실패 확인** — Run: `./gradlew test --tests '*ClaudeDamiClientTest'` → Expected: FAIL

- [ ] **Step 3: 구현**

  `reply(request, tools, withUi)`는 `.system(systemPrompt(withUi))`를 쓴다. 그 밖의 흐름은 지금과 같다. 시스템 프롬프트가 두 종류가 되므로 캐시 항목도 두 개가 된다.

  `SYSTEM_PROMPT`의 `[지역과 장소]` 절에서 "동행과 이동수단이 정해지지 않았으면 한 번은 묻습니다."를 아래 문장으로 바꾼다.

  > 동행과 이동수단이 정해지지 않았으면 한 번은 묻습니다. [이전 대화]에서 이미 물었으면 다시 묻지 않습니다.

  `UI_GUIDE` 문구는 그대로 쓴다.

  ```
  [ui]
  - ui는 답 아래에 보여 줄 여행 부품 목록입니다. 순서가 화면 순서이고 0~5개입니다. 필요 없으면 빈 배열입니다(인사, 거절, 일반 질문).
  - 쓸 수 있는 component: PlaceCard, DatePicker, CompanionPicker, PlaceCompare, PlanPreview, AskDami, PrimaryButton. 다른 이름은 쓰지 않습니다.
  - PlaceCard: 이번 답의 places를 이 자리에 보여 줍니다. places가 있을 때만 씁니다. 다른 필드는 비웁니다.
  - DatePicker: 여행 날짜가 비었고 이번 메시지로 날짜를 정하지 않았을 때 씁니다.
  - CompanionPicker: 동행이 비어 있을 때 씁니다. 쓸 때는 text에도 누구와 가는지 묻는 문장을 씁니다. 이미 물었으면 쓰지 않습니다.
  - PlaceCompare: 사용자가 두 곳 중 고민할 때 씁니다. contentIds에 두 곳의 id, recommendId에 권하는 곳 id, reason에 권하는 이유(40자 이내)를 씁니다. 비교 내용은 서버가 데이터로 채우니 쓰지 않습니다.
  - PlanPreview와 PrimaryButton: 일정을 만들 준비가 됐을 때(지역·날짜·바구니 2곳 이상) 함께 씁니다.
  - AskDami: 사용자가 이어서 물어볼 만한 질문을 question에 30자 이내 한 줄로 씁니다. 최대 2개입니다. AskDami를 쓰면 suggestions는 빈 배열로 둡니다.
  ```

- [ ] **Step 4: 통과 확인** — Run: `./gradlew test --tests '*ClaudeDamiClient*'` → Expected: PASS

- [ ] **Step 5: 커밋** — `feat(dami): 담이가 여행 부품을 고르도록 모델 출력과 지시문 확장` + `#265`

---

### Task 4: 두곳비교 비교 줄 만들기

**Files:**
- Create: `server/src/main/java/travel_agency/pick_trip/domain/dami/ui/DamiCompareFacts.java`
- Test: `server/src/test/java/travel_agency/pick_trip/domain/dami/ui/DamiCompareFactsTest.java`

**Interfaces:**
- Produces: `public static List<String> DamiCompareFacts.of(String restDate, ContentTraits traits)`
  - 최대 3줄, 순수 함수다.
  - `restDate`는 `ContentDetail.getRestDate()`, `traits`는 `ContentTraitService.findTraits`의 값이다. 둘 다 null일 수 있다.

- [ ] **Step 1: 실패하는 테스트 작성**
  - `of_ordersByPriorityAndCapsAtThree`: 아래 입력이면 결과가 `["주차 가능", "유모차 가능", "걷기 쉬움"]`이다.
    - traits: walking `EASY`, indoor `OUTDOOR`, tags `{PARKING, STROLLER_OK, KID_FRIENDLY}`
    - restDate: `"월요일"`
  - `of_restDateStripsHtmlAndTruncates`: traits가 null이고 restDate가 `"매주 월요일<br>설날 당일 및 추석 당일 휴관입니다"`면 결과는 `["휴무: 매주 월요일 설날 당일 및 추석 …"]`처럼 줄 하나다.
    - 태그를 공백으로 바꾸고 공백을 하나로 합친다.
    - `"휴무: "` 뒤 본문이 20자를 넘으면 20자로 자르고 `…`를 붙인다.
  - `of_nullInputs_empty`: `of(null, null)`은 빈 목록이다.

- [ ] **Step 2: 실패 확인** — Run: `./gradlew test --tests '*DamiCompareFactsTest'` → Expected: FAIL

- [ ] **Step 3: 구현**

  아래 순서대로 있는 것만 담고 3개에서 멈춘다.

  | 순서 | 조건 | 문구 |
  |---|---|---|
  | 1 | `PARKING` | "주차 가능" |
  | 2 | `STROLLER_OK` | "유모차 가능" |
  | 3 | 걷기 `EASY` / `MODERATE` / `HARD` | "걷기 쉬움" / "걷기 보통" / "걷기 많음" |
  | 4 | 실내외 `INDOOR` / `OUTDOOR` / `MIXED` | "실내" / "실외" / "실내·실외" |
  | 5 | `KID_FRIENDLY` | "아이와 가기 좋음" |
  | 6 | `SENIOR_FRIENDLY` | "어르신도 편함" |
  | 7 | restDate가 비어 있지 않음 | "휴무: …" |

- [ ] **Step 4: 통과 확인** — 같은 명령 → PASS

- [ ] **Step 5: 커밋** — `feat(dami): 두곳비교 비교 줄을 검수 특성·휴무일로 만들기` + `#265`

---

### Task 5: `DamiUiAssembler` — 부품 검증과 A2UI 조립

**Files:**
- Create: `server/src/main/java/travel_agency/pick_trip/domain/dami/ui/DamiUiAssembler.java`(`@Component`)
- Test: `server/src/test/java/travel_agency/pick_trip/domain/dami/ui/DamiUiAssemblerTest.java`(Mockito로 저장소·특성 서비스를 목으로 둔다)
- Test: `server/src/test/java/travel_agency/pick_trip/domain/dami/ui/DamiUiConformanceTest.java`(Task 1의 `A2uiSchemas.validateMessages` 사용)

**Interfaces:**
- Consumes:
  - `ModelUiBlock`(Task 3)
  - `DamiCompareFacts.of`(Task 4)
  - `DamiReadiness.Result`
  - `DamiPlace`, `DamiTrip`, `DamiAction`
  - `ContentSummaries.fromEntity`
  - `TravelContentRepository.findAllById`
  - `ContentDetailRepository.findAllById`
  - `ContentTraitService.findTraits`
- Produces:
  - `public static final String CATALOG_ID = "pick-trip:dami-travel/1"`
  - `public List<Map<String, Object>> assemble(List<ModelUiBlock> blocks, List<DamiPlace> places, DamiTrip trip, List<DamiAction> actions, DamiReadiness.Result readiness)`
    - 부품이 하나도 남지 않으면 `List.of()`
    - 남으면 메시지 1개짜리 목록
  - 테스트용 생성자. surface id 공급자 `Supplier<String>`를 받는다. 운영에서는 `"dami-" + UUID.randomUUID()`다.

**통과 조건**(설계 문서 "서버 검증과 조립" 표 그대로):
- 입력 순서대로 검사한다. 이름이 카탈로그 7종이 아니면 버린다(`Stack` 포함).
- 같은 부품이 두 번 나오면 뒤엣것을 버린다. 단 `AskDami`는 2개까지 허용한다. 통과한 부품이 5개가 되면 멈춘다.
- `PlaceCompare`
  - `contentIds`가 정확히 2개이고 서로 달라야 한다.
  - 두 곳 모두 `TravelContentRepository`에 있고 `DataStatus.ACTIVE`여야 하며, `ContentSummaries.fromEntity`가 비어 있지 않아야 한다.
  - 두 곳의 `region`이 같아야 한다.
  - `recommendId`는 null이거나 둘 중 하나여야 한다. 그 밖의 값이면 null로 바꿔 계속한다.
  - `reason`은 null이거나 strip 후 40자 이하여야 한다. 넘으면 부품을 버린다.
- `PlaceCard`: `places`에서 (통과한) `PlaceCompare`의 두 id를 뺀 뒤에도 남는 장소가 있어야 한다.
  - `PlaceCompare`가 목록 뒤쪽에 있어도 결과가 같아야 한다. 그래서 두 단계로 처리한다. 먼저 `PlaceCompare`를 확정하고, 그다음 나머지를 검사한다.
- `CompanionPicker`: 적용 후 동행이 null일 때만 통과한다.
- `PlanPreview`: `readiness.readyToPlan()`일 때만 통과한다.
- `AskDami`: `question`을 strip한 결과가 1~30자이고 `\n`·`\r`이 없어야 한다.
- `DatePicker`, `PrimaryButton`: 항상 통과한다.

**적용 후 trip**: `trip`에 검증된 `actions`를 순서대로 적용한다.
- `SET_REGION` → region
- `SET_TRIP_DATE` → startDate·nights
- `SET_COMPANION` → companion(null이면 해제)
- `SET_TRAVEL_MODES` → travelModes

**조립 결과**(키 순서는 상관없음):

```json
{"version":"1.0","createSurface":{
  "surfaceId":"<supplier>","catalogId":"pick-trip:dami-travel/1",
  "components":[
    {"id":"root","component":"Stack","children":["c1","c2"]},
    {"id":"c1","component":"DatePicker","startDate":{"@path":"/trip/startDate"},"nights":{"@path":"/trip/nights"},"action":{"event":{"name":"set_trip_date"}}},
    {"id":"c2","component":"AskDami","question":"1박이면 충분해?","action":{"event":{"name":"ask_dami","userMessage":"1박이면 충분해?"}}}
  ],
  "dataModel":{
    "trip":{"region":"HADONG","startDate":"2026-12-20","nights":1,"companion":null,"travelModes":["CAR"]},
    "placeList":["<PlaceCard에 보일 id>"],
    "places":{"<id>":{"content":<ContentSummaryResponse>,"reason":"…"}},
    "compare":{"<id>":["주차 가능","유모차 가능"]}
  }}}
```

- 부품 id는 통과한 순서대로 `c1`부터 매긴다.
- 부품별 속성은 Task 1 카탈로그 표를 따른다. 이벤트 이름은 다음과 같다.
  - `PlaceCard`: `add_place` / `add_all` / `make_plan`
  - `CompanionPicker`: `set_companion`(값은 `{"@path":"/trip/companion"}`)
  - `PlaceCompare`: `add_place`(`facts`는 `{"@path":"/compare"}`)
  - `PlanPreview`: `trip`은 `{"@path":"/trip"}`
  - `PrimaryButton`: `intent: "MAKE_PLAN"`, `make_plan`
- `dataModel.places`에는 `placeList`와 비교 두 곳에 쓰인 장소만 넣는다.
  - `placeList` 장소는 `DamiPlace`의 `content`와 `reason`을 그대로 넣는다.
  - 비교 장소는 `ContentSummaries.fromEntity` 결과와 이유 `""`를 넣는다.
- `startDate`는 `yyyy-MM-dd` 문자열이다. 날짜가 없으면 `startDate`와 `nights`는 null이다.
- `compare`는 비교 부품이 있을 때만 채운다. 상세는 `ContentDetailRepository.findAllById`로, 특성은 `ContentTraitService.findTraits`로 한 번에 읽는다.
- 버린 부품마다 이유 코드를 센다(`unknown`, `duplicate`, `limit`, `invalid`, `notReady`, `companionSet`, `noPlaces`). `log.info("담이 부품 {}개를 버렸습니다. reasons={}", n, counts)`로 개수만 남긴다.

- [ ] **Step 1: 실패하는 테스트 작성**(`DamiUiAssemblerTest`)
  - `assemble_dateAndAsk_buildsSingleCreateSurface`: 블록 `[DatePicker, AskDami("1박이면 충분해?")]`이면 메시지 1개가 나온다.
    - `version`은 `"1.0"`, `catalogId`는 일치, `components[0]`은 `{"id":"root","component":"Stack","children":["c1","c2"]}`다.
    - `c2.action.event.userMessage`는 `"1박이면 충분해?"`다.
  - `assemble_malformedBlocks_ignored`: 아래 입력은 모두 결과가 `List.of()`다.
    - `null`
    - `List.of()`
    - `[null, {component:null}, {component:""}, {component:"Stack"}, {component:"Nope"}]`
  - `assemble_capsAtFiveAndAllowsTwoAskDami`: 블록 `[DatePicker, DatePicker, AskDami a, AskDami b, AskDami c, PrimaryButton, PlanPreview(ready), …]`이면 통과는 5개이고, 두 번째 `DatePicker`와 세 번째 `AskDami`는 빠진다.
  - `assemble_placeCompare_rejectsInvalidPairs`: 아래 각 경우 `PlaceCompare`가 결과에 없다.
    - id 1개
    - 같은 id 2개
    - 한쪽이 DB에 없음
    - 한쪽이 `INACTIVE`
    - 지역이 다름
    - `reason`이 41자
  - `assemble_placeCompare_invalidRecommendIdBecomesNull`: `recommendId`가 둘 중 하나가 아니면 부품은 남고 `recommendId` 속성이 없다(null).
  - `assemble_placeCardExcludesCompared`: `places=[A,B,C]`, 블록 `[PlaceCard, PlaceCompare(A,B)]`이면 `placeList`는 `["C"]`다. `places=[A,B]`이면 `PlaceCard`가 빠진다.
  - `assemble_companionPicker_onlyWhenCompanionEmptyAfterActions`: 다음 두 경우 빠진다.
    - trip.companion이 `WITH_CHILD`
    - trip.companion은 null이지만 `SET_COMPANION(WITH_PARENTS)` action이 있음
  - `assemble_planPreview_requiresReady`: `readyToPlan=false`면 빠진다.
  - `assemble_askDami_rules`: 아래 question은 모두 빠진다.
    - `" "`
    - `"줄\n바꿈"`
    - 31자 문자열
  - `assemble_dataModelTripReflectsActions`: trip의 날짜가 없고 `SET_TRIP_DATE(2026-12-20, 1)`이 있으면 `dataModel.trip.startDate`는 `"2026-12-20"`, `nights`는 `1`이다.

- [ ] **Step 2: 실패 확인** — Run: `./gradlew test --tests '*DamiUiAssemblerTest'` → Expected: FAIL

- [ ] **Step 3: 구현** — 위 규칙 그대로 구현한다.

- [ ] **Step 4: 통과 확인** — 같은 명령 → PASS

- [ ] **Step 5: 적합성 테스트 작성**(`DamiUiConformanceTest`)
  - `assembled_allComponents_conformToV1Schema`: 7종이 다 나오는 입력으로 조립한다. 장소는 목으로 준비하고, `readyToPlan=true`, 동행 null이다.
  - 결과를 Jackson 3 `JsonMapper`로 문자열로 바꿔 `A2uiSchemas.validateMessages`에 넣는다. 결과는 빈 목록이어야 한다.

- [ ] **Step 6: 통과 확인** — Run: `./gradlew test --tests '*DamiUi*'` → Expected: PASS. 실패하면 카탈로그(Task 1)나 조립 형식 중 규격과 다른 쪽을 고친다. 스키마는 고치지 않는다.

- [ ] **Step 7: 커밋** — `feat(dami): 담이 부품을 검증해 A2UI createSurface로 조립` + `#265`

---

### Task 6: `DamiService`에 연결

**Files:**
- Modify: `server/src/main/java/travel_agency/pick_trip/domain/dami/service/DamiService.java`
- Test: `server/src/test/java/travel_agency/pick_trip/domain/dami/service/DamiServiceTest.java`

**Interfaces:**
- Consumes:
  - `DamiProperties.uiEnabled()`, `DamiMessageRequest.supportsCatalog`(Task 2)
  - `DamiAiClient.reply(req, tools, withUi)`(Task 3)
  - `DamiUiAssembler.assemble`, `CATALOG_ID`(Task 5)
- Produces: 두 생성자 모두에 `DamiUiAssembler uiAssembler, boolean uiEnabled`를 추가한다. 테스트용 생성자에서는 `Duration turnTimeout` 앞에 둔다.

**흐름:**
1. `boolean withUi = uiEnabled && req.supportsCatalog(DamiUiAssembler.CATALOG_ID)`를 구한다.
2. `aiClient.reply(req, tools, withUi)`를 부른다.
3. 지금 하는 대로 카드, actions, readiness를 만든다.
4. `withUi`일 때만 `a2ui = uiAssembler.assemble(reply.ui(), places, req.trip(), actions, readiness)`를 만들고, 아니면 `List.of()`다.
5. `a2ui`에 `AskDami` 부품이 있으면 `suggestions`를 `List.of()`로 비운다.

- [ ] **Step 1: 테스트 수정·추가**
  - 기존 테스트의 `aiClient.reply(any(), any())` 스텁을 3인자 `aiClient.reply(any(), any(), anyBoolean())`로 바꾼다. 생성자 호출에는 목 `DamiUiAssembler`와 `true`를 넣는다.
  - 추가 테스트:
    - `reply_oldClient_noUiAndAssemblerNotCalled`: `supportedCatalogIds` 없음 → `aiClient.reply(..., false)`, 조립기는 호출되지 않음, `a2ui`는 `[]`.
    - `reply_uiDisabled_noSurfaceAndSuggestionsKept`: 설정 false + 카탈로그 지원 → 위와 같고, `suggestions`는 그대로.
    - `reply_supportedClient_passesUiAndReturnsSurface`: 조립기가 메시지 1개를 돌려주면 응답 `a2ui`가 그 값이다. `aiClient.reply(..., true)`가 호출된다.
    - `reply_askDamiSurvives_clearsSuggestions`: 조립 결과에 `AskDami` 컴포넌트가 있으면 `suggestions`는 `[]`, 없으면 그대로.

- [ ] **Step 2: 실패 확인** — Run: `./gradlew test --tests '*DamiServiceTest'` → Expected: FAIL

- [ ] **Step 3: 위 흐름대로 구현** — `AskDami` 존재 여부는 `createSurface.components`에서 `component`가 `"AskDami"`인 항목이 있는지로 본다.

- [ ] **Step 4: 전체 통과 확인** — Run: `./gradlew test` → Expected: PASS(전체)

- [ ] **Step 5: 커밋** — `feat(dami): 지원 앱 요청에만 담이 부품을 조립해 응답에 싣기` + `#265`

---

## 끝난 뒤

- `./gradlew test` 전체 통과와 커밋 목록(`git log --oneline main..`)을 확인한다.
- 이슈 #265의 완료 조건을 하나씩 대조한다.
- 머지와 push는 하지 않는다. 결과를 사용자에게 보고한다.
