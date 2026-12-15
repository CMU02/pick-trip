# 담이 흐름 3단계: 말로 세부 편집 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 사용자가 담이에게 말로 우선순위·머무는 시간·첫째 날 출발 시각을 바꾸고, 담이가 바꾼 내용을 "이전 → 이후" 카드로 보고 되돌릴 수 있게 한다.

**Architecture:**
- **서버:** action 3종(`SET_DEPART_TIME`, `SET_PRIORITY`, `SET_STAY_MINUTES`)을 계약에 더하고, 검증기가 범위·대상 id를 확인해 적용 순서로 정렬한다. 지시문과 `[지금 여행 상태]`에 출발 시각·우선순위·머무는 시간을 싣는다.
- **앱:** 한 턴의 action을 적용하기 직전에 여행 상태 스냅숏을 뜨고, 적용한 step으로 "이후" 스냅숏을 계산한다. 두 스냅숏의 차이로 변경 카드를 그리고, 되돌리기는 지금 상태가 "이후"와 같을 때만 "이전" 스냅숏을 통째로 복원한다.

**Tech Stack:** Spring Boot 4.2 / Java 21 / Jackson 3 / Spring AI 2.1(Anthropic) / JUnit5·Mockito, Expo(React Native) / TypeScript / styled-components / Vitest / Bun

**Spec:** `docs/superpowers/specs/2026-12-11-dami-chat-trip-flow-design.md`, "구현 단계" 3번과 "담이 대화 API"·"앱"의 변경 카드 문단. 이슈 #232.

## Global Constraints

**작업 환경**
- 모든 경로는 worktree `E:/picktrip-feat-232` 기준이다. 서버 패키지 루트는 `server/src/main/java/travel_agency/pick_trip/`다(`gloal` 철자 그대로).
- 서버 gradle은 `JAVA_HOME=~/.jdks/openjdk-21.0.2 ./gradlew ...`로 실행한다. Testcontainers 테스트 6개는 Docker가 없어 로컬에서 `initializationError`로 실패한다. CI에서 확인한다.
- 앱 확인: `bunx tsc --noEmit`, `bun run test:run`, 바꾼 파일 `bunx biome check <파일>`. push 전에는 CI와 같은 `bunx biome check .`(앱 전체)를 돌린다.
- `Array.prototype.sort`에는 항상 비교 함수를 준다(SonarCloud 신뢰성 게이트).
- 계약을 바꾸는 태스크는 그 계약을 쓰는 기존 테스트도 같은 커밋에서 고친다. 중간 커밋도 컴파일·테스트가 통과해야 한다.

**계약 (서버·앱 공통, 값 그대로)**
- `DamiActionType` 선언 순서 = 적용 순서: `SET_REGION, SET_TRIP_DATE, SET_COMPANION, SET_STYLES, SET_TRAVEL_MODES, SET_DEPART_TIME, ADD_PLACES, REMOVE_PLACE, SET_PRIORITY, SET_STAY_MINUTES`.
- `DamiAction`에 필드 3개를 뒤에 더한다: `priority`(`MUST_VISIT`|`PREFERRED`|`OPTIONAL`), `stayMinutes`(정수), `departTime`(JSON 문자열 `"HH:mm"`). 기존 필드는 그대로라 응답 변경은 추가뿐이다. action마다 그 타입이 쓰는 필드만 채우고 나머지는 null이다.
- `SET_DEPART_TIME`: `departTime`만. 05:00~18:00 포함(`GenerateItineraryRequest.DAY_START_MIN/MAX`). 1일차 시작 시각이다.
- `SET_PRIORITY`: `contentIds` + `priority`. `SET_STAY_MINUTES`: `contentIds` + `stayMinutes`(10~480, 바구니 API와 같은 범위).
- 두 항목 action의 id 규칙:
  - `contentIds`가 비었거나 null 원소가 있거나, 요청 `trip.basket`에 없는 id가 하나라도 있으면 action 전체를 버린다(`REMOVE_PLACE`와 같은 규칙).
  - 같은 턴에 빠지는 id(`REMOVE_PLACE`)는 그 id만 뺀다. 최종 응답에 `SET_REGION`이 남으면(바구니가 비므로) 항목 편집을 모두 버린다.
  - 같은 id가 여러 번 오면 마지막 값을 쓰고, 순서도 마지막으로 지정된 자리로 옮긴다(`remove` 후 `put`). 응답은 그 순서에서 값이 처음 나온 순으로 값마다 action 하나로 묶는다.

**범위**
- 이슈 #232 범위만 한다. 2단계에서 미룬 "여러 지역을 고른 뒤 섞인 바구니", "꽉 찬 바구니에서 지역 변경과 담기가 함께 올 때의 비대칭", "지역 하나를 권하지 않는 추천 품질"은 이 브랜치에서 하지 않는다(별도 이슈).
- 서버에 바구니 상태를 저장하지 않는다. 바구니는 지금처럼 기기 로컬이다.

**보안·호환**
- 기존 API 응답 필드는 바꾸지 않는다. DB 스키마는 바꾸지 않는다.
- 프롬프트 전문과 모델 응답 원문은 운영 로그에 남기지 않는다.

**제품 문구 (그대로 쓴다)**
- 변경 카드 제목 `이렇게 바꿨어요`, 버튼 `바구니에서 보기`·`되돌리기`, 되돌린 뒤 `되돌렸어요`.
- `바구니에서 보기`는 항상 보인다. 되돌리기 자리에는 상태에 따라 다음 줄이 대신 보인다: 머무는 시간 제약이면 `머무는 시간은 바구니에서 다시 바꿔 주세요.`, 그 뒤에 상태가 바뀌었으면 `그 뒤로 바뀐 것이 있어 되돌릴 수 없어요.`, 복원 실패면 `되돌리지 못했어요. 바구니에서 확인해 주세요.`
- 값이 없을 때 `정하지 않음`, 머무는 시간이 없을 때 `기본`.

**커밋**
- `<type>(scope): 한국어 제목`, 푸터 `#232`.

## Review Focus

1. **날짜 변경과 출발 시각이 한 턴에 온다.** "2박 3일로 바꾸고 10시에 출발할래"에서 날짜 변경이 일차별 시작 시각을 비운 뒤 출발 시각이 들어가야 한다. 턴 시작 때 읽은 옛 `dayStartTimesByDay`를 펼쳐 넣으면 비운 값이 되살아난다.
   - 테스트: Task 1 `actions_departTimeSortedAfterTripDate`, Task 5 `apply_tripDateThenDepartTime_keepsOnlyNewTime`.
2. **같은 턴에 빠지거나 지역이 바뀌는 장소의 편집.** "쌍계사 빼고 꼭 가기로" 같은 모순, 또는 지역 변경으로 바구니가 비는 턴의 우선순위 변경은 버려져야 한다.
   - 테스트: Task 1 `itemEdits_onRemovedId_dropped`, `itemEdits_withRegionChange_dropped`.
3. **모델이 깨진 시각을 낸다.** `"10시"`, `"25:00"`, `""` 같은 값이 와도 답 전체가 502로 실패하지 않고 그 action만 버려진다. 앱도 범위 밖 시각을 넣지 않는다(일정 생성 400 방지).
   - 테스트: Task 1 `modelAction_unparsableDepartTime_dropsOnlyThatAction`, Task 3 `plan_departTime_outOfRangeSkipped`.
4. **되돌리기 전에 사용자가 상태를 바꿨다.** 답을 기다리거나 변경 카드를 본 뒤 바구니 탭에서 손으로 바꾼 것을 되돌리기가 조용히 덮으면 안 된다. 지금 상태가 카드의 "이후"와 다르면 되돌리지 않는다.
   - 테스트: Task 5 `undo_whenStateChangedAfterCard_refuses`.
5. **되돌리기를 연달아 누르거나 되돌리는 중에 보낸다.** 복원이 두 번 돌거나, 반만 복원된 상태가 서버로 가면 안 된다.
   - 테스트: Task 5 `undo_whilePending_ignored`, `send_whileUndoing_ignored`.

---

## File Structure

| 파일 | 책임 | Task |
|---|---|---|
| `server/.../domain/dami/dto/response/DamiActionType.java` | 새 타입 3종, 선언 순서 = 적용 순서 | 1 |
| `server/.../domain/dami/dto/response/DamiAction.java` | 필드 `priority`·`stayMinutes`·`departTime` 추가 | 1 |
| `server/.../infra/ai/dami/DamiModelReply.java` | `ModelAction`에 세 필드. `departTime`은 문자열로 받아 안전하게 해석 | 1 |
| `server/.../domain/dami/service/DamiActionValidator.java` | 새 타입 검증·묶기·정렬 | 1 |
| `server/.../infra/ai/dami/ClaudeDamiClient.java` | 지시문 `[actions]`, `[지금 여행 상태]`에 출발 시각·우선순위·머무는 시간 | 2 |
| `server/scripts/dami-scenarios.sh` | 시나리오 5b·5d를 실제 바구니 항목 이름으로 | 2 |
| `.agents/docs/server/api-endpoints.md` | 담이 action 표 | 2 |
| `app/types/dami.ts`, `app/services/damiActions.ts` | 새 타입·step, 서버 값 → 앱 값 | 3 |
| `app/hooks/useBasket.ts` | `toBasketItem` 공용화, 쓰기 직렬화, `replaceItems` | 4, 5 |
| `app/utils/damiChanges.ts` (신규) | 스냅숏, step 반영, 차이 행, 되돌리기 가능 여부 (순수 함수) | 4 |
| `app/contexts/AppStateContext.tsx` | `restoreDamiSnapshot` | 5 |
| `app/hooks/useDamiChat.ts` | 새 step 적용, 변경 정보, 되돌리기 | 5 |
| `app/components/dami/DamiChangeCard.tsx` (신규), `DamiChat.tsx`, `damiCardRules.ts`, `screens/HomeContent.tsx`, `navigation/MainTabNavigator.tsx` | 변경 카드와 `바구니에서 보기` | 6 |
| `.agents/docs/product/key-usage-flow.md`, `key-features.md` | 말로 편집·변경 카드 | 7 |

---

### Task 1: 서버 action 계약 확장과 검증

**Files:**
- Modify: `DamiActionType.java`, `DamiAction.java`, `infra/ai/dami/DamiModelReply.java`, `service/DamiActionValidator.java`, `service/DamiReadiness.java`(변경 없으면 테스트만), 그리고 `new DamiAction(...)`·`new ModelAction(...)`을 부르는 모든 곳
- Test: `server/src/test/.../domain/dami/service/DamiActionValidatorTest.java`, `DamiReadinessTest.java`, `DamiServiceTest.java`, `server/src/test/.../infra/ai/dami/ClaudeDamiClientTest.java`

**Interfaces:**
- Produces: `DamiAction(DamiActionType type, String region, LocalDate startDate, Integer nights, TravelCondition companion, List<TravelCondition> styles, List<TravelMode> travelModes, List<String> contentIds, Priority priority, Integer stayMinutes, @JsonFormat(pattern = "HH:mm") LocalTime departTime)`. `Priority`는 `domain.basket.entity.Priority`. `@JsonFormat`은 이 프로젝트의 Jackson 3 설정에서 실제로 적용되는 패키지를 쓴다(직렬화 테스트로 확인).
- Produces: `ModelAction`에 `Priority priority, Integer stayMinutes, String departTime`. `departTime`에는 `@JsonPropertyDescription("SET_DEPART_TIME일 때 첫째 날 출발 시각 HH:mm(05:00~18:00). 다른 action은 null")`, `priority`·`stayMinutes`에도 쓰는 타입을 적은 설명을 붙인다.
- `ModelAction.toAction()`: `SET_DEPART_TIME`인데 `departTime`이 null·blank이거나 `HH:mm`/`HH:mm:ss`로 해석되지 않으면 null(그 action만 버림). 다른 타입의 깨진 `departTime`은 무시하고 null로 둔다.

- [ ] **Step 1: 실패하는 검증 테스트를 쓴다** (`DamiActionValidatorTest`)
  - `departTime_inRange_kept`: `10:00` → `SET_DEPART_TIME` 하나. `05:00`, `18:00` 유지. `04:59`, `18:01`, null 버림.
  - `actions_departTimeSortedAfterTripDate`: 입력 `[SET_DEPART_TIME, SET_PRIORITY, SET_TRIP_DATE]` → 출력 타입 순서 `[SET_TRIP_DATE, SET_DEPART_TIME, SET_PRIORITY]`.
  - `priority_basketIds_kept`, `priority_idNotInBasket_dropsWholeAction`(`[A, X]`, X는 바구니 밖 → action 없음), `priority_nullOrEmpty_dropped`(priority null, ids 빈 목록, ids에 null 원소).
  - `stayMinutes_range`: 9·481·null 버림, 10·480 유지.
  - `itemEdits_onRemovedId_dropped`: `REMOVE_PLACE [A]` + `SET_PRIORITY [A,B] OPTIONAL` → `SET_PRIORITY` ids `[B]`.
  - `itemEdits_withRegionChange_dropped`: 바구니가 하동인데 `SET_REGION YEONGJU` + `SET_STAY_MINUTES [A] 120` → `SET_STAY_MINUTES` 없음.
  - `itemEdits_regionCancelledToCurrent_kept`: `SET_REGION HADONG`(지금 지역과 같아 빠짐) + `SET_PRIORITY [A] MUST_VISIT` → `SET_PRIORITY` 유지.
  - `itemEdits_sameIdTwice_lastWins_groupedByValue`: `[A] MUST_VISIT`, `[B] MUST_VISIT`, `[A] OPTIONAL` → `[{MUST_VISIT, [B]}, {OPTIONAL, [A]}]`.
  - `itemEdits_foreignFieldsStripped`: 모델이 `SET_PRIORITY`에 `region`·`stayMinutes`를 채워도 결과에는 `contentIds`·`priority`만 남는다.
- [ ] **Step 2: 실패하는 해석·직렬화 테스트를 쓴다**
  - `ClaudeDamiClientTest.modelAction_unparsableDepartTime_dropsOnlyThatAction`: `"10시"`, `"25:00"`, `"9:5"`, `""` → 그 action만 null, 같은 답의 다른 action은 그대로.
  - `ClaudeDamiClientTest.modelAction_departTimeWithSeconds_parsed`: `"10:00:00"` → `10:00`.
  - 기존 `parse_schemaShapedActionsWithNullAndEmptyFillers_tolerated`에 새 세 필드의 `""`·null 채움을 더해 답 전체가 실패하지 않는지 확인한다. `"priority":"HIGH"`도 실패시키지 않는다.
  - 기존 `parse_unknownActionTypeAndUppercaseMood_tolerated`의 모르는 타입 예시 `"SET_PRIORITY"`를 `"UNKNOWN_ACTION"`으로 바꾼다.
  - `DamiActionValidatorTest`(또는 응답 DTO 테스트) `departTime_serializedAsHourMinute`: 프로젝트의 `JsonMapper`로 `DamiAction`을 직렬화하면 `"departTime":"10:00"`이다.
  - `DamiReadinessTest.compute_itemEditsDoNotChangeMissing`.
- [ ] **Step 3: 실패를 확인한다**
  Run: `cd server && JAVA_HOME=~/.jdks/openjdk-21.0.2 ./gradlew test --tests '*DamiActionValidatorTest' --tests '*ClaudeDamiClientTest' --tests '*DamiReadinessTest'`
  Expected: 컴파일 실패 또는 새 테스트 FAIL
- [ ] **Step 4: 구현한다**
  - 검증기: `SET_DEPART_TIME`은 지금 `EnumMap`에 넣는다. 항목 편집 두 종은 `LinkedHashMap<String, 값>`에 모으되 이미 있는 키는 `remove` 후 `put`한다. `addPlaces`와 같은 지역 `SET_REGION` 정리까지 끝난 뒤 제외 규칙(빠지는 id, 최종 `SET_REGION` 존재)을 적용하고 값별로 묶는다. 최종 목록은 타입으로 안정 정렬한다.
  - `DamiServiceTest` 등 `ModelAction`·`DamiAction` 생성자를 쓰는 기존 테스트를 새 시그니처로 고친다.
- [ ] **Step 5: 통과를 확인한다** Run: `./gradlew test --tests '*Dami*'` Expected: PASS
- [ ] **Step 6: 커밋한다** `feat(server): 담이 action에 우선순위·머무는 시간·출발 시각 추가`

### Task 2: 지시문과 여행 상태 프롬프트, 문서, 시나리오

**Files:**
- Modify: `infra/ai/dami/ClaudeDamiClient.java`, `server/scripts/dami-scenarios.sh`, `.agents/docs/server/api-endpoints.md`
- Test: `ClaudeDamiClientTest.java`

**Interfaces:**
- Consumes: Task 1의 `DamiAction` 필드와 타입 이름.

- [ ] **Step 1: 실패하는 테스트를 쓴다**
  - `buildUserPrompt_includesDepartTimeAndItemEdits`: `trip.departTime = 10:00`, 바구니 `{A, "최참판댁", "MUST_VISIT", 120}` → `- 첫째 날 출발: 10:00`과 `최참판댁 (A, 하동, 꼭 가기, 머무는 시간 120분)`. 출발 시각이 null이면 `- 첫째 날 출발: -`.
  - 우선순위가 null·blank면 라벨을 생략하고, 머무는 시간이 null이면 `머무는 시간 기본`. 모르는 우선순위 문자열은 라벨 없이 원문을 쓴다. 기존 테스트의 `"화개장터 (126, 하동"` 시작 부분과 `.doesNotContain("null")`이 계속 통과해야 한다(필요하면 기대 문자열을 새 형식으로 고친다).
- [ ] **Step 2: 실패를 확인한다** Run: `./gradlew test --tests '*ClaudeDamiClientTest'` Expected: FAIL
- [ ] **Step 3: 구현한다**
  - `[actions]`에 더한다: `SET_DEPART_TIME`은 `departTime`(HH:mm, 05:00~18:00, 첫째 날 출발 시각), `SET_PRIORITY`는 `contentIds`와 `priority`(MUST_VISIT 꼭 가기, PREFERRED 가면 좋음, OPTIONAL 시간 남으면), `SET_STAY_MINUTES`는 `contentIds`와 `stayMinutes`(10~480분). 세 action의 id는 바구니에 있는 id만 쓰고, 바구니에 없는 장소는 먼저 담을지 묻는다. 둘째 날 이후 출발 시각은 action 없이 바구니에서 바꾸라고 안내한다.
  - 시나리오 스크립트: jq가 있을 때 바구니 첫 항목 이름(`BASKET[0].title`)으로 5b `"<이름>에서 2시간 있을래"`(기대 `SET_STAY_MINUTES 120`)와 새 5d `"<이름>은 꼭 가고 싶어"`(기대 `SET_PRIORITY MUST_VISIT`)를 보낸다. 5a 제목은 `SET_TRIP_DATE nights=2 + SET_DEPART_TIME 10:00`. 본문은 stdin(`--data-binary @-`)으로 보내는 기존 방식을 유지한다.
  - `api-endpoints.md` 담이 action 표에 세 타입과 필드, 검증 범위, 적용 순서를 더한다.
- [ ] **Step 4: 통과를 확인한다** (Step 2 명령) Expected: PASS. `bash -n server/scripts/dami-scenarios.sh` 통과.
- [ ] **Step 5: 커밋한다** 코드 `feat(server): 담이 지시문과 여행 상태에 세부 편집 정보 추가`, 문서·스크립트 `docs: 담이 세부 편집 action 문서와 시나리오 추가`.

### Task 3: 앱 action 타입과 계획

**Files:**
- Modify: `app/types/dami.ts`, `app/services/damiActions.ts`, `app/hooks/useDamiChat.ts`(planDamiActions 호출 인자만), `app/hooks/useDamiChat.test.ts`(`act` 헬퍼에 새 필드)
- Test: `app/services/damiActions.test.ts`

**Interfaces:**
- Produces: `DamiActionType`에 세 값, `DamiAction`에 `priority: string | null; stayMinutes: number | null; departTime: string | null`.
- Produces: `DamiStep`에 `{ kind: 'departTime'; time: string }`(`HH:mm`), `{ kind: 'priority'; contentIds: string[]; priority: Priority }`, `{ kind: 'stayMinutes'; contentIds: string[]; minutes: number }`.
- Changes: `planDamiActions(actions, current: { regionId: string | null; hasBasketItems: boolean; tripDate: TripDate | null })`. 지금 날짜·박 수와 같은 `SET_TRIP_DATE`는 step을 만들지 않는다(날짜 변경이 일차별 시작 시각을 조용히 비우지 않게).

- [ ] **Step 1: 실패하는 테스트를 쓴다**
  - `plan_departTime`: `'10:00'` → `{kind:'departTime', time:'10:00'}`, `'10:00:00'` → `'10:00'`.
  - `plan_departTime_outOfRangeSkipped`: null, `'10시'`, `'25:99'`, `'04:59'`, `'18:01'` → step 없음. `'05:00'`, `'18:00'`은 step.
  - `plan_priority_mapsApiValue`: `MUST_VISIT` → `'must'`, `PREFERRED` → `'good'`, `OPTIONAL` → `'optional'`, 모르는 값 → step 없음.
  - `plan_stayMinutes_range`: 120 → step, 9·481·1.5 → step 없음.
  - `plan_sameTripDate_skipped`: current `tripDate`가 같은 시작일·박 수면 step 없음.
  - `plan_keepsServerOrder`: `[SET_TRIP_DATE, SET_DEPART_TIME, SET_PRIORITY]` → step 순서 그대로.
- [ ] **Step 2: 실패 확인** Run: `cd app && bun run test:run services/damiActions.test.ts` Expected: FAIL
- [ ] **Step 3: 구현한다** `PRIORITY_FROM_API`는 기존 `invert(PRIORITY_TO_API)`. 머무는 시간 범위는 `utils/stayDuration.ts`의 `STAY_MIN_MINUTES`·`STAY_MAX_MINUTES`. 시각은 `/^\d{2}:\d{2}(:\d{2})?$/`이고 `parseTimeToMinutes`(utils/tripDate)가 300~1080분이면 앞 5자를 쓴다. `useDamiChat`은 `current`에 `tripDate`를 넘긴다.
- [ ] **Step 4: 통과 확인** `bun run test:run`, `bunx tsc --noEmit` Expected: PASS
- [ ] **Step 5: 커밋한다** `feat(app): 담이 세부 편집 action 계획 추가`

### Task 4: 변경 스냅숏과 차이 계산 (순수 함수)

**Files:**
- Create: `app/utils/damiChanges.ts`
- Modify: `app/hooks/useBasket.ts`(`toBasketItem` 꺼내기)
- Test: `app/utils/damiChanges.test.ts`

**Interfaces:**
- Consumes: Task 3의 `DamiStep`.
- Produces (`useBasket.ts`): `export function toBasketItem(content: Content, priority: Priority): BasketItem` — `addItem`이 쓰는 변환을 그대로 꺼낸 것. `addItem`도 이것을 쓴다.
- Produces (`damiChanges.ts`):
  ```ts
  export interface DamiSnapshot {
    selectedRegions: string[];
    tripDate: TripDate | null;
    dayStartTimesByDay: Record<number, string>;
    companion: CompanionType | null;
    stylePrefs: StylePreference[];
    travelModes: TravelMode[];
    startContentId: string | null;
    basketItems: BasketItem[];
  }
  export interface DamiChangeRow { label: string; before: string; after: string }
  export function snapshotOf(app: DamiSnapshot): DamiSnapshot; // 필드만 골라 복사(바구니 항목도 복사)
  export function nextSnapshot(s: DamiSnapshot, step: DamiStep, added?: Content[]): DamiSnapshot;
  export function diffSnapshots(before: DamiSnapshot, after: DamiSnapshot, today?: Date): DamiChangeRow[];
  export function canUndo(before: DamiSnapshot, after: DamiSnapshot): boolean;
  export function sameSnapshot(a: DamiSnapshot, b: DamiSnapshot): boolean;
  ```
- step 반영 규칙(앱의 실제 setter와 같게): `region` → `selectedRegions=[id]`, `basketItems=[]`, `dayStartTimesByDay={}`, `startContentId=null`. `tripDate` → 교체(`durationType = toDurationType(nights)`), `dayStartTimesByDay={}`. `departTime` → `{...dayStartTimesByDay, 1: time}`. `addPlaces` → `added`(실제로 담은 Content만)를 `toBasketItem(c, 'good')`로 뒤에 붙이고 이미 있는 id는 건너뛴다. `removePlaces` → 항목을 빼고, 빠진 항목이 `startContentId`면 null. `priority`·`stayMinutes` → 해당 항목만. `companion`·`styles`·`travelModes`는 교체.

- [ ] **Step 1: 실패하는 테스트를 쓴다**
  - `next_tripDateThenDepartTime`: 시작 `{1:'09:00', 2:'08:00'}` → tripDate step 뒤 departTime `'10:00'` → `{1:'10:00'}`.
  - `next_regionClearsBasketTimesAndStart`, `next_removeStartPlace_clearsStart`.
  - `diff_rows`: 박 수 1 → 2, 출발 시각 없음 → `10:00`, 최참판댁 머무는 시간 null → 120 → 행 `['여행 날짜', '12월 20일 출발 · 1박 2일', '12월 20일 출발 · 2박 3일']`, `['첫째 날 출발', '정하지 않음', '10:00']`, `['최참판댁 머무는 시간', '기본', '2시간']`. 바뀌지 않은 값은 행이 없다.
  - `diff_laterDayTimesCleared`: `{2:'08:00'}` → `{}`이면 `['2일째 출발', '08:00', '정하지 않음']`.
  - `diff_dateYearShownWhenYearsDiffer`: 2026-12-20 → 2027-12-20이면 두 값에 연도가 붙어 서로 다르다. 바뀌었는지는 문자열이 아니라 `TripDate` 값(시작일 `getTime()`·박 수)으로 판정한다.
  - `diff_titleFallsBackToContentId`: `title`이 null인 항목은 `contentId`로 행 라벨을 만든다.
  - `diff_basketMembership`: 2곳 → 3곳이면 `['바구니', '2곳', '3곳']` 한 행. 우선순위·머무는 시간 행은 앞뒤 모두 있는 항목만.
  - `canUndo_stayFromNull_false`, `canUndo_stayFromValue_true`, `canUndo_addOrRemoveWithNullStayItems_true`(머무는 시간이 null인 항목이 있어도 머무는 시간을 바꾸지 않은 턴은 true).
  - `sameSnapshot_ignoresKeyOrder`: `dayStartTimesByDay` 키 순서만 다르면 같다. `Date`는 `getTime()`으로 비교한다. `startContentId`가 다르면 다르다.
- [ ] **Step 2: 실패 확인** Run: `bun run test:run utils/damiChanges.test.ts` Expected: FAIL
- [ ] **Step 3: 구현한다** 행 문구: 지역은 `REGIONS` 이름(여러 곳이면 `, `), 날짜는 `M월 D일 출발 · N박 N+1일`(0박은 `당일치기`, 앞뒤 연도가 다르면 `YYYY년 ` 접두), 동행·스타일은 `constants/companions.ts` 라벨, 이동수단 `자동차`·`대중교통`, 시작 시각은 1일째 `첫째 날 출발`·그 뒤 `N일째 출발`, 우선순위 `PRIORITY_LABELS`, 머무는 시간 `formatMinutesDuration`, 빈 값 `정하지 않음`(머무는 시간만 `기본`). 시작 장소(`startContentId`)는 행으로 만들지 않는다. 행 순서: 지역 → 날짜 → 동행 → 스타일 → 이동수단 → 일차 출발(일차 오름차순) → 바구니 → 항목별 우선순위·머무는 시간(바구니 순서).
- [ ] **Step 4: 통과 확인** `bun run test:run`, `bunx tsc --noEmit` Expected: PASS
- [ ] **Step 5: 커밋한다** `feat(app): 담이 변경 전후 스냅숏과 차이 계산 추가`

### Task 5: 적용과 되돌리기

**Files:**
- Modify: `app/hooks/useBasket.ts`, `app/contexts/AppStateContext.tsx`, `app/hooks/useDamiChat.ts`
- Test: `app/hooks/useDamiChat.test.ts`(기존 `applyDamiReply` 테스트는 새 반환형으로 고친다)

**Interfaces:**
- Consumes: Task 3 step, Task 4 함수.
- Produces (`useBasket`):
  - `persist`의 저장을 promise 체인으로 직렬화한다(`saveBasket`이 호출 순서대로 끝나게). 메모리 값(`latest.current`)은 지금처럼 즉시 바뀐다.
  - `replaceItems(items: BasketItem[]): Promise<void>`.
- Produces (컨텍스트): `restoreDamiSnapshot(s: DamiSnapshot): Promise<void>` — `setSelectedRegions`, 날짜는 원시 `setTripDate`(날짜 변경 핸들러가 아니라서 시작 시각을 비우지 않음), `setDayStartTimesByDay`, `setCompanion`, `setStylePrefs`, `setTravelModes`, `replaceItems`, 마지막에 `setStartContentId`. 컨텍스트 값 `damiSnapshot: DamiSnapshot`(렌더마다 `snapshotOf`로 만든 값)도 노출한다.
- Produces (`useDamiChat`):
  - `DamiChange = { rows: DamiChangeRow[]; before: DamiSnapshot; after: DamiSnapshot; undo: 'available' | 'stayLimit' | 'undone' | 'changed' | 'failed' }`.
  - `'dami'` 메시지에 선택 필드 `change?: DamiChange`를 둔다(별도 메시지·id 없음). 이벤트 `{ type: 'change'; epoch; reply: DamiReply; change: DamiChange }`는 `m.reply === reply`인 메시지에 붙이고, `{ type: 'undo-state'; epoch; reply; undo }`는 그 메시지의 `undo`만 바꾼다. 둘 다 epoch가 다르면 버린다.
  - `undo`는 `pending`을 쓴다: `{ type: 'undo-start' }`가 `pending`을 true로(이미 pending이면 상태 그대로), 끝나면 기존 `settle`.
  - `latestChange(messages)`: 마지막 `change`가 붙은 `dami` 메시지이고 그 뒤에 사용자 말풍선이 없을 때만 돌려준다.
  - 훅 반환에 `undo(reply: DamiReply): Promise<void>`.
  - `DamiApplyDeps`에 `getSnapshot: () => DamiSnapshot`, `setDayStartTimesByDay`, `updateItemPriority`, `updateItemStayMinutes`, `getItemIdByContentId: () => Record<string, string>`을 더한다. `applyDamiReply`는 `{ bubble: DamiLocalMessage | null; change: { before: DamiSnapshot; after: DamiSnapshot } | null }`을 돌려준다.

- [ ] **Step 1: 실패하는 테스트를 쓴다**
  - `apply_tripDateThenDepartTime_keepsOnlyNewTime`: 시작 시각 `{1:'09:00', 2:'08:00'}`, actions `[SET_TRIP_DATE, SET_DEPART_TIME 10:00]` → `setDayStartTimesByDay` 마지막 인자 `{1:'10:00'}`.
  - `apply_departTimeOnly_keepsOtherDays`: `{2:'08:00'}`에서 `SET_DEPART_TIME 10:00`만 → `{1:'10:00', 2:'08:00'}`. 값은 적용 순간의 `getSnapshot()`에서 읽는다.
  - `apply_priorityAndStay_useItemIds`: `getItemIdByContentId()` → `{A:'itemA'}` → `updateItemPriority('itemA','must')`, `updateItemStayMinutes('itemA',120)`. 바구니에 없는 id는 부르지 않는다.
  - `apply_beforeSnapshotTakenAfterRegionConfirm`: 확인 알림 동안 `getSnapshot()` 값이 바뀌면 `before`는 바뀐 값이다.
  - `apply_addPlacesFiltered_afterHasOnlyAdded`: 다른 지역 장소를 거른 턴의 `after.basketItems`에는 실제로 담은 장소만 있다.
  - `apply_returnsChange_whenStateChanged` / `apply_noEffectiveChange_returnsNullChange`.
  - `apply_regionCancelled_noChange`, `apply_failure_noChange`(기존 말풍선은 그대로).
  - 리듀서: `reduce_change_attachesToReply`, `reduce_changeWithStaleEpoch_ignored`, `latestChange_hiddenAfterUserMessage`.
  - `undo_restoresBefore`: 지금 `damiSnapshot`이 `after`와 같으면 `restoreDamiSnapshot(before)` 뒤 `undo: 'undone'`.
  - `undo_whenStateChangedAfterCard_refuses`: 다르면 복원하지 않고 `'changed'`.
  - `undo_restoreThrows_failed`: 복원이 throw하면 `'failed'`.
  - `undo_whilePending_ignored`: 답을 기다리는 중이나 되돌리는 중에 누르면 아무것도 하지 않는다.
  - `send_whileUndoing_ignored`.
  - `undo_afterReset_ignored`: 복원 중 epoch가 바뀌면 `undo-state`가 버려진다.
- [ ] **Step 2: 실패 확인** Run: `bun run test:run hooks/useDamiChat.test.ts` Expected: FAIL
- [ ] **Step 3: 구현한다**
  - 적용: 지역 확인을 통과한 직후 `before = getSnapshot()`. step마다 `nextSnapshot`으로 `after`를 굴린다. `departTime` step은 이 턴에 지역·날짜 step이 있었으면 굴린 스냅숏의 값을, 없으면 그 순간의 `getSnapshot().dayStartTimesByDay`에 1일째만 바꾼 값을 넘긴다. `addPlaces`는 지역으로 거른 뒤 실제로 담은 Content를 `nextSnapshot`에 넘긴다.
  - `diffSnapshots(before, after)`가 비면 change는 null. 지역 확인 취소·적용 실패면 change는 null.
  - `run`: change가 있으면 `reply` 다음에 `change` 이벤트로 붙인다(`undo`는 `canUndo`면 `'available'`, 아니면 `'stayLimit'`).
  - `undo`: `latestChange`의 reply가 아니거나 `pending`이면 무시. `undo-start` → 지금 `damiSnapshot`이 `after`와 `sameSnapshot`이 아니면 `'changed'` → 같으면 `restoreDamiSnapshot(before)`(실패 시 `'failed'`) → `'undone'` → `settle`. 모든 이벤트에 시작 때의 epoch를 싣는다.
- [ ] **Step 4: 통과 확인** `bun run test:run`, `bunx tsc --noEmit` Expected: PASS
- [ ] **Step 5: 커밋한다** 바구니 쓰기 직렬화는 `fix(app): 바구니 저장을 호출 순서대로 끝나게 함`으로 먼저, 나머지는 `feat(app): 담이 세부 편집 적용과 마지막 변경 되돌리기`.

### Task 6: 변경 카드 UI와 바구니에서 보기

**Files:**
- Create: `app/components/dami/DamiChangeCard.tsx`
- Modify: `app/components/dami/DamiChat.tsx`, `app/components/dami/damiCardRules.ts`, `app/screens/HomeContent.tsx`, `app/navigation/MainTabNavigator.tsx`
- Test: `app/components/dami/damiPlaceCard.test.ts`(규칙 테스트가 있는 파일)

**Interfaces:**
- Consumes: Task 5의 `change`, `latestChange`, `undo`.
- Produces: `changeCardUndoArea(change, { isLatest, pending }): 'button' | 'button-disabled' | 'undone' | 'stayLimit' | 'changed' | 'failed' | 'none'`.
- Produces: `DamiChat`·`HomeContent` prop `onOpenBasket: () => void`. 탭 화면에서 `navigation.navigate('Basket')`.

- [ ] **Step 1: 실패하는 테스트를 쓴다** `changeCardUndoArea`
  - `undone`이면 최신 여부와 상관없이 `'undone'`(되돌린 카드는 대화가 이어져도 `되돌렸어요`를 유지).
  - 최신이 아니면 `'none'`.
  - 최신이고 `available`이면 `pending`에 따라 `'button'`·`'button-disabled'`. `stayLimit`·`changed`·`failed`는 그 값.
- [ ] **Step 2: 실패 확인** Run: `bun run test:run components/dami` Expected: FAIL
- [ ] **Step 3: 구현한다**
  - 카드는 그 `dami` 말풍선 안에서 장소 카드 다음, 제안 칩 앞에 그린다(제안 칩이 대화 맨 아래에 남게).
  - 카드: 제목 `이렇게 바꿨어요`, 행마다 라벨 + `이전 → 이후`(이전 값은 흐린 색). `바구니에서 보기` 버튼은 항상, 그 옆 되돌리기 영역은 `changeCardUndoArea` 결과대로 버튼 또는 Global Constraints의 문구. 기존 `COLORS`·`FONT` 토큰과 `DamiBubble` 여백을 쓴다.
  - 버튼 접근성 라벨: `바구니에서 보기`, `되돌리기`.
- [ ] **Step 4: 통과 확인** `bun run test:run`, `bunx tsc --noEmit`, 바꾼 파일 `bunx biome check` Expected: PASS
- [ ] **Step 5: 커밋한다** `feat(app): 담이 변경 카드와 바구니에서 보기 추가`

### Task 7: 문서와 전체 확인

**Files:**
- Modify: `.agents/docs/product/key-usage-flow.md`, `.agents/docs/product/key-features.md`

- [ ] **Step 1:** 두 문서의 담이 흐름에 "말로 우선순위·머무는 시간·첫째 날 출발 시각 바꾸기, 변경 카드와 마지막 변경 되돌리기(머무는 시간을 기본으로 되돌리는 것은 안 됨, 그 뒤 상태가 바뀌면 안 됨)"를 더한다. 커밋 `docs: 담이 말로 세부 편집 흐름 반영`.
- [ ] **Step 2: 전체 확인**
  - `cd server && JAVA_HOME=~/.jdks/openjdk-21.0.2 ./gradlew test` → Testcontainers 6개 말고 모두 통과.
  - `cd app && bunx tsc --noEmit && bun run test:run && bunx biome check .` → 통과.
  - `cd client && bun run test` → 통과(바뀐 것 없음, 이슈 완료 조건).
- [ ] **Step 3: 실제 Haiku 확인 (머지 뒤)** 로컬에는 키와 DB가 없다. `main` 머지로 운영에 배포된 뒤 `bash server/scripts/dami-scenarios.sh https://api.pick-trip.app`의 5a·5b·5c·5d 결과를 PR 댓글로 남긴다.
