# 담이 흐름 3단계: 말로 세부 편집 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 사용자가 담이에게 말로 우선순위·머무는 시간·첫째 날 출발 시각을 바꾸고, 담이가 바꾼 내용을 "이전 → 이후" 카드로 보고 되돌릴 수 있게 한다.

**Architecture:**
- **서버:** action 3종(`SET_DEPART_TIME`, `SET_PRIORITY`, `SET_STAY_MINUTES`)을 계약에 더하고, 검증기가 범위·대상 id를 확인해 적용 순서로 정렬한다. 지시문과 `[지금 여행 상태]`에 출발 시각·우선순위·머무는 시간을 싣는다.
- **앱:** 한 턴의 action을 적용하기 전에 여행 상태 스냅숏을 뜨고, 적용한 step으로 "이후" 스냅숏을 계산한다. 두 스냅숏의 차이로 변경 카드를 그리고, 되돌리기는 "이전" 스냅숏을 통째로 복원한다.

**Tech Stack:** Spring Boot 4 / Java 21 / Spring AI 2.0(Anthropic) / JUnit5·Mockito, Expo(React Native) / TypeScript / styled-components / Vitest / Bun

**Spec:** `docs/superpowers/specs/2026-12-11-dami-chat-trip-flow-design.md`, "구현 단계" 3번과 "담이 대화 API"·"앱"의 변경 카드 문단. 이슈 #232.

## Global Constraints

**작업 환경**
- 모든 경로는 worktree `E:/picktrip-feat-232` 기준이다. 서버 패키지 루트는 `server/src/main/java/travel_agency/pick_trip/`다(`gloal` 철자 그대로).
- 서버 gradle은 `JAVA_HOME=~/.jdks/openjdk-21.0.2 ./gradlew ...`로 실행한다. Testcontainers 테스트 6개는 Docker가 없어 로컬에서 `initializationError`로 실패한다. CI에서 확인한다.
- 앱 확인: `bunx tsc --noEmit`, `bun run test:run`, 바꾼 파일 `bunx biome check <파일>`. push 전에는 CI와 같은 `bunx biome check .`(앱 전체)를 돌린다.
- `Array.prototype.sort`에는 항상 비교 함수를 준다(SonarCloud 신뢰성 게이트).

**계약 (서버·앱 공통, 값 그대로)**
- `DamiActionType` 선언 순서 = 적용 순서: `SET_REGION, SET_TRIP_DATE, SET_COMPANION, SET_STYLES, SET_TRAVEL_MODES, SET_DEPART_TIME, ADD_PLACES, REMOVE_PLACE, SET_PRIORITY, SET_STAY_MINUTES`.
- `DamiAction`에 필드 3개를 뒤에 더한다: `priority`(`MUST_VISIT`|`PREFERRED`|`OPTIONAL`), `stayMinutes`(정수), `departTime`(`"HH:mm"`). 기존 필드는 그대로라 응답 변경은 추가뿐이다.
- `SET_DEPART_TIME`: `departTime`만. 05:00~18:00 포함(`GenerateItineraryRequest.DAY_START_MIN/MAX`). 1일차 시작 시각이다.
- `SET_PRIORITY`: `contentIds` + `priority`. `SET_STAY_MINUTES`: `contentIds` + `stayMinutes`(10~480, 바구니 API와 같은 범위).
- 두 항목 action의 id는 요청 `trip.basket`에 있어야 한다. 같은 턴에 빠지는 id(`REMOVE_PLACE`)와, 같은 턴에 지역이 바뀌면(바구니가 비므로) 전부 버린다. 같은 id가 여러 번 오면 마지막 값을 쓴다. 응답은 값마다 action 하나로 묶고 id는 처음 나온 순서를 따른다.

**범위**
- 이슈 #232 범위만 한다. 2단계에서 미룬 "여러 지역을 고른 뒤 섞인 바구니", "꽉 찬 바구니에서 지역 변경과 담기가 함께 올 때의 비대칭", "지역 하나를 권하지 않는 추천 품질"은 이 브랜치에서 하지 않는다(별도 이슈).
- 서버에 바구니 상태를 저장하지 않는다. 바구니는 지금처럼 기기 로컬이다.

**보안·호환**
- 기존 API 응답 필드는 바꾸지 않는다. DB 스키마는 바꾸지 않는다.
- 프롬프트 전문과 모델 응답 원문은 운영 로그에 남기지 않는다.

**제품 문구 (그대로 쓴다)**
- 변경 카드 제목 `이렇게 바꿨어요`, 버튼 `바구니에서 보기`·`되돌리기`, 되돌린 뒤 `되돌렸어요`.
- 되돌릴 수 없을 때 버튼 대신 보이는 줄: 머무는 시간 제약이면 `머무는 시간은 바구니에서 다시 바꿔 주세요.`, 그 뒤에 상태가 바뀌었으면 `그 뒤로 바뀐 것이 있어 되돌릴 수 없어요.`
- 값이 없을 때 `정하지 않음`, 머무는 시간이 없을 때 `기본`.

**커밋**
- `<type>(scope): 한국어 제목`, 푸터 `#232`.

## Review Focus

1. **날짜 변경과 출발 시각이 한 턴에 온다.** "2박 3일로 바꾸고 10시에 출발할래"에서 날짜 변경이 일차별 시작 시각을 비운 뒤 출발 시각이 들어가야 한다. 앱이 턴 시작 때 읽은 옛 `dayStartTimesByDay`를 펼쳐 넣으면 비운 값이 되살아난다.
   - 테스트: Task 1 `actions_departTimeSortedAfterTripDate`, Task 5 `apply_tripDateThenDepartTime_keepsOnlyNewTime`.
2. **같은 턴에 빠지거나 지역이 바뀌는 장소의 편집.** "쌍계사 빼고 꼭 가기로" 같은 모순, 또는 지역 변경으로 바구니가 비는 턴의 우선순위 변경은 버려져야 한다. 없는 항목을 앱이 고치려다 실패하면 안 된다.
   - 테스트: Task 1 `itemEdits_onRemovedId_dropped`, `itemEdits_withRegionChange_dropped`.
3. **모델이 깨진 시각을 낸다.** `"10시"`, `"25:00"`, `"9:5"` 같은 값이 와도 답 전체가 502로 실패하지 않고 그 action만 버려진다.
   - 테스트: Task 1 `modelAction_unparsableDepartTime_dropsOnlyThatAction`.
4. **되돌리기 전에 사용자가 바구니를 직접 고쳤다.** 변경 카드 뒤에 바구니 탭에서 손으로 바꾼 것을 되돌리기가 조용히 덮으면 안 된다. 현재 상태가 카드의 "이후"와 다르면 되돌리지 않는다.
   - 테스트: Task 5 `undo_whenStateChangedAfterCard_refuses`.
5. **머무는 시간을 "지정 안 함"으로 되돌릴 수 없다.** 이전 값이 null인 머무는 시간을 바꾼 턴은 되돌리기 버튼을 보이지 않는다(서버 PATCH가 null을 "미변경"으로 봄).
   - 테스트: Task 4 `canUndo_stayFromNull_false`.

---

## File Structure

| 파일 | 책임 | Task |
|---|---|---|
| `server/.../domain/dami/dto/response/DamiActionType.java` | 새 타입 3종, 선언 순서 = 적용 순서 | 1 |
| `server/.../domain/dami/dto/response/DamiAction.java` | 필드 `priority`·`stayMinutes`·`departTime` 추가 | 1 |
| `server/.../infra/ai/dami/DamiModelReply.java` | `ModelAction`에 세 필드, `departTime`은 문자열로 받아 안전하게 해석 | 1 |
| `server/.../domain/dami/service/DamiActionValidator.java` | 새 타입 검증·묶기·정렬 | 1 |
| `server/.../infra/ai/dami/ClaudeDamiClient.java` | 지시문 `[actions]`, `[지금 여행 상태]`에 출발 시각·우선순위·머무는 시간 | 2 |
| `server/scripts/dami-scenarios.sh` | 시나리오 5a·5b 기대값 문구 | 2 |
| `.agents/docs/server/api-endpoints.md` | 담이 action 표 | 2 |
| `app/types/dami.ts`, `app/services/damiActions.ts` | 새 타입·step, 서버 값 → 앱 값 | 3 |
| `app/utils/damiChanges.ts` (신규) | 스냅숏, step 반영, 차이 행, 되돌리기 가능 여부 (순수 함수) | 4 |
| `app/hooks/useBasket.ts`, `app/contexts/AppStateContext.tsx` | `replaceItems`, `restoreDamiSnapshot` | 5 |
| `app/hooks/useDamiChat.ts` | 새 step 적용, 변경 메시지, 되돌리기 | 5 |
| `app/components/dami/DamiChangeCard.tsx` (신규), `DamiChat.tsx`, `screens/HomeContent.tsx`, `navigation/MainTabNavigator.tsx` | 변경 카드와 `바구니에서 보기` | 6 |
| `.agents/docs/product/key-usage-flow.md`, `key-features.md` | 말로 편집·변경 카드 | 7 |

---

### Task 1: 서버 action 계약 확장과 검증

**Files:**
- Modify: `DamiActionType.java`, `DamiAction.java`, `infra/ai/dami/DamiModelReply.java`, `service/DamiActionValidator.java`, 그리고 `new DamiAction(...)`을 부르는 모든 곳(검증기·테스트)
- Test: `server/src/test/.../dami/DamiActionValidatorTest.java`, `ClaudeDamiClientReplyTest.java`(또는 `DamiModelReply`를 다루는 기존 테스트), `DamiReadinessTest.java`

**Interfaces:**
- Produces: `DamiAction(DamiActionType type, String region, LocalDate startDate, Integer nights, TravelCondition companion, List<TravelCondition> styles, List<TravelMode> travelModes, List<String> contentIds, Priority priority, Integer stayMinutes, LocalTime departTime)`. `Priority`는 `domain.basket.entity.Priority`.
- Produces: `ModelAction`에 `Priority priority, Integer stayMinutes, String departTime`. `toAction()`은 `departTime`이 null이 아니고 `HH:mm`(또는 `HH:mm:ss`)로 해석되지 않으면 `SET_DEPART_TIME` action을 null로 돌려 버린다. 다른 타입의 action에 붙은 깨진 `departTime`은 무시하고 null로 둔다.
- Produces: 응답 JSON의 `departTime`은 `"HH:mm"` 문자열이다(`@JsonFormat(pattern = "HH:mm")`).

- [ ] **Step 1: 실패하는 테스트를 쓴다** (`DamiActionValidatorTest`)
  - `departTime_inRange_kept`: `10:00` → `SET_DEPART_TIME` 하나, `departTime == 10:00`.
  - `departTime_outOfRange_dropped`: `04:59`, `18:01`, null → 버림. `05:00`, `18:00`은 유지.
  - `actions_departTimeSortedAfterTripDate`: 입력 순서 `[SET_DEPART_TIME, SET_PRIORITY, SET_TRIP_DATE]` → 출력 타입 순서 `[SET_TRIP_DATE, SET_DEPART_TIME, SET_PRIORITY]`.
  - `priority_basketIds_kept`: 바구니 `A,B`, `SET_PRIORITY [A] MUST_VISIT` → 유지.
  - `priority_idNotInBasket_dropped`, `priority_nullPriority_dropped`, `priority_emptyIds_dropped`.
  - `stayMinutes_range`: 9·481·null 버림, 10·480 유지.
  - `itemEdits_onRemovedId_dropped`: `REMOVE_PLACE [A]` + `SET_PRIORITY [A,B] OPTIONAL` → `SET_PRIORITY`의 ids가 `[B]`.
  - `itemEdits_withRegionChange_dropped`: 바구니가 하동인데 `SET_REGION YEONGJU` + `SET_STAY_MINUTES [A] 120` → `SET_STAY_MINUTES` 없음.
  - `itemEdits_sameIdTwice_lastWins_groupedByValue`: `SET_PRIORITY [A] MUST_VISIT`, `SET_PRIORITY [B] MUST_VISIT`, `SET_PRIORITY [A] OPTIONAL` → `[{MUST_VISIT, [B]}, {OPTIONAL, [A]}]` 순서로 두 action.
- [ ] **Step 2: 모델 해석 테스트를 쓴다**
  - `modelAction_unparsableDepartTime_dropsOnlyThatAction`: `departTime`이 `"10시"`, `"25:00"`, `"9:5"`인 `SET_DEPART_TIME`은 `toAction()`이 null. 같은 답의 다른 action은 그대로.
  - `modelAction_departTimeWithSeconds_parsed`: `"10:00:00"` → `10:00`.
  - `modelReply_unknownPriority_readAsNull`: JSON `"priority":"HIGH"`가 답 전체를 실패시키지 않는다(기존 `READ_UNKNOWN_ENUM_VALUES_AS_NULL` 설정 확인).
- [ ] **Step 3: 테스트가 실패하는지 확인한다**
  Run: `cd server && JAVA_HOME=~/.jdks/openjdk-21.0.2 ./gradlew test --tests '*DamiActionValidatorTest' --tests '*ClaudeDamiClientReplyTest'`
  Expected: 컴파일 실패 또는 새 테스트 FAIL
- [ ] **Step 4: 구현한다**
  - 검증기: 단일 타입(`SET_DEPART_TIME`)은 지금 `EnumMap`에 넣는다. 항목 편집 두 종은 `LinkedHashMap<String contentId, 값>`에 모은 뒤, `addPlaces`와 같은 지역 `SET_REGION` 정리까지 끝난 다음에 제외 규칙(빠지는 id, 최종 `SET_REGION` 존재)을 적용하고 값별로 묶는다. 최종 목록은 타입으로 안정 정렬한다.
  - `DamiReadiness`는 새 타입을 `default`로 넘긴다(바구니 개수·날짜에 영향 없음). 테스트 `compute_itemEditsDoNotChangeMissing` 하나로 고정한다.
- [ ] **Step 5: 테스트가 통과하는지 확인한다** (Step 3 명령, 그리고 `--tests '*Dami*'` 전체) Expected: PASS
- [ ] **Step 6: 커밋한다** `feat(server): 담이 action에 우선순위·머무는 시간·출발 시각 추가`

### Task 2: 지시문과 여행 상태 프롬프트, 문서

**Files:**
- Modify: `infra/ai/dami/ClaudeDamiClient.java`, `server/scripts/dami-scenarios.sh`, `.agents/docs/server/api-endpoints.md`
- Test: `ClaudeDamiClientTest.java`(`buildUserPrompt` 테스트가 있는 파일)

**Interfaces:**
- Consumes: Task 1의 `DamiAction` 필드와 타입 이름.

- [ ] **Step 1: 실패하는 테스트를 쓴다**
  - `buildUserPrompt_includesDepartTimeAndItemEdits`: `trip.departTime = 10:00`, 바구니 항목 `{A, "최참판댁", "MUST_VISIT", 120}` → 프롬프트에 `- 첫째 날 출발: 10:00`과 `최참판댁 (A, 하동, 꼭 가기, 머무는 시간 120분)`이 들어간다. 출발 시각이 null이면 `- 첫째 날 출발: -`, 머무는 시간이 null이면 `머무는 시간 기본`.
  - 우선순위 라벨은 `Priority`의 한국어 라벨(`꼭 가기`·`가면 좋음`·`시간 남으면`)을 쓴다. 바구니 항목의 `priority` 문자열이 모르는 값이면 라벨 없이 원문을 쓴다.
- [ ] **Step 2: 실패를 확인한다** Run: `./gradlew test --tests '*ClaudeDamiClientTest'` Expected: FAIL
- [ ] **Step 3: 구현한다**
  - `[actions]`에 다음 규칙을 더한다: `SET_DEPART_TIME`은 `departTime`(HH:mm, 05:00~18:00, 첫째 날 출발 시각), `SET_PRIORITY`는 `contentIds`와 `priority`(MUST_VISIT 꼭 가기, PREFERRED 가면 좋음, OPTIONAL 시간 남으면), `SET_STAY_MINUTES`는 `contentIds`와 `stayMinutes`(10~480분). 세 action의 id는 바구니에 있는 id만 쓰고, 바구니에 없는 장소는 먼저 담을지 묻는다.
  - 둘째 날 이후 출발 시각은 action을 내지 않고 바구니에서 바꾸라고 안내한다.
  - 시나리오 스크립트 5a 제목을 `SET_TRIP_DATE nights=2 + SET_DEPART_TIME 10:00`, 5b를 `SET_STAY_MINUTES 120 (최참판댁이 바구니에 있을 때)`로 바꾼다. 5의 `BASKET`에 바구니 첫 항목을 최참판댁으로 바꾸지는 않는다(DB id를 모름) — 5b는 바구니에 없으면 "먼저 담을지 묻는다"가 기대값임을 제목에 함께 적는다.
  - `api-endpoints.md` 담이 action 표에 세 타입과 필드, 검증 범위, 정렬 순서를 더한다.
- [ ] **Step 4: 통과를 확인한다** (Step 2 명령) Expected: PASS. `bash -n server/scripts/dami-scenarios.sh` 통과.
- [ ] **Step 5: 커밋한다** `feat(server): 담이 지시문과 여행 상태에 세부 편집 정보 추가`, 문서는 `docs: 담이 세부 편집 action 문서화`로 나눈다.

### Task 3: 앱 action 타입과 계획

**Files:**
- Modify: `app/types/dami.ts`, `app/services/damiActions.ts`
- Test: `app/services/damiActions.test.ts`

**Interfaces:**
- Produces: `DamiActionType`에 세 값, `DamiAction`에 `priority: string | null; stayMinutes: number | null; departTime: string | null`.
- Produces: `DamiStep`에 `{ kind: 'departTime'; time: string }`(`HH:mm`), `{ kind: 'priority'; contentIds: string[]; priority: Priority }`, `{ kind: 'stayMinutes'; contentIds: string[]; minutes: number }`.

- [ ] **Step 1: 실패하는 테스트를 쓴다**
  - `plan_departTime`: `{type:'SET_DEPART_TIME', departTime:'10:00'}` → `{kind:'departTime', time:'10:00'}`. `'10:00:00'` → `'10:00'`. `null`·`'10시'` → step 없음.
  - `plan_priority_mapsApiValue`: `MUST_VISIT` → `'must'`, `PREFERRED` → `'good'`, `OPTIONAL` → `'optional'`, 모르는 값 → step 없음.
  - `plan_stayMinutes_range`: 120 → step, 9·481·1.5 → step 없음.
  - `plan_keepsServerOrder`: `[SET_TRIP_DATE, SET_DEPART_TIME, SET_PRIORITY]` → step 순서 그대로.
- [ ] **Step 2: 실패 확인** Run: `cd app && bun run test:run services/damiActions.test.ts` Expected: FAIL
- [ ] **Step 3: 구현한다** `PRIORITY_FROM_API`는 기존 `invert(PRIORITY_TO_API)`로 만든다. 범위 상수는 `utils/stayDuration.ts`의 `STAY_MIN_MINUTES`·`STAY_MAX_MINUTES`를 쓴다. 시각은 `/^\d{2}:\d{2}(:\d{2})?$/`일 때만 앞 5자를 쓴다.
- [ ] **Step 4: 통과 확인** (Step 2 명령) Expected: PASS
- [ ] **Step 5: 커밋한다** `feat(app): 담이 세부 편집 action 계획 추가`

### Task 4: 변경 스냅숏과 차이 계산 (순수 함수)

**Files:**
- Create: `app/utils/damiChanges.ts`
- Test: `app/utils/damiChanges.test.ts`

**Interfaces:**
- Consumes: Task 3의 `DamiStep`.
- Produces:
  ```ts
  export interface DamiSnapshot {
    selectedRegions: string[];
    tripDate: TripDate | null;
    dayStartTimesByDay: Record<number, string>;
    companion: CompanionType | null;
    stylePrefs: StylePreference[];
    travelModes: TravelMode[];
    basketItems: BasketItem[];
  }
  export interface DamiChangeRow { label: string; before: string; after: string }
  // 컨텍스트 값에서 스냅숏을 뜬다. 바구니 항목은 복사한다.
  export function snapshotOf(app: Omit<DamiSnapshot, never>): DamiSnapshot;
  export function nextSnapshot(s: DamiSnapshot, step: DamiStep, added?: Content[]): DamiSnapshot;
  export function diffSnapshots(before: DamiSnapshot, after: DamiSnapshot): DamiChangeRow[];
  export function canUndo(before: DamiSnapshot, after: DamiSnapshot): boolean;
  export function sameSnapshot(a: DamiSnapshot, b: DamiSnapshot): boolean;
  ```
- step 반영 규칙(앱의 실제 setter와 같게): `region` → `selectedRegions=[id]`, `basketItems=[]`, `dayStartTimesByDay={}`. `tripDate` → `tripDate` 교체(`durationType = toDurationType(nights)`), `dayStartTimesByDay={}`. `departTime` → `{...dayStartTimesByDay, 1: time}`. `addPlaces` → `added`의 Content를 `useBasket.addItem`과 같은 모양(`itemId = contentId = content.id`, `title = name`, `thumbnailUrl = imageUrl`, `priority 'good'`, 머무는 시간 null)으로 뒤에 붙이고 이미 있는 id는 건너뛴다. `removePlaces`·`priority`·`stayMinutes`는 해당 항목만 바꾼다. `companion`·`styles`·`travelModes`는 교체.

- [ ] **Step 1: 실패하는 테스트를 쓴다**
  - `next_tripDateThenDepartTime`: 시작 `dayStartTimesByDay {1:'09:00', 2:'08:00'}` → tripDate step 뒤 departTime `'10:00'` → `{1:'10:00'}`.
  - `next_regionClearsBasketAndTimes`.
  - `diff_rows`: 박 수 1 → 2와 출발 시각 없음 → `10:00`, 최참판댁 머무는 시간 null → 120 → 행 `['여행 날짜', '12월 20일 출발 · 1박 2일', '12월 20일 출발 · 2박 3일']`, `['첫째 날 출발', '정하지 않음', '10:00']`, `['최참판댁 머무는 시간', '기본', '2시간']`. 바뀌지 않은 값은 행이 없다.
  - `diff_basketMembership`: 2곳 → 3곳이면 `['바구니', '2곳', '3곳']` 한 행. 우선순위·머무는 시간 행은 앞뒤 모두 있는 항목만.
  - `canUndo_stayFromNull_false`, `canUndo_stayFromValue_true`, `canUndo_noStayChange_true`.
  - `sameSnapshot_ignoresKeyOrder`: 같은 내용의 `dayStartTimesByDay`가 키 순서만 달라도 같다. `Date`는 `getTime()`으로 비교한다.
- [ ] **Step 2: 실패 확인** Run: `bun run test:run utils/damiChanges.test.ts` Expected: FAIL
- [ ] **Step 3: 구현한다** 행 문구: 지역은 `REGIONS`의 이름(여러 곳이면 `, `로 잇기), 날짜는 `M월 D일 출발 · N박 N+1일`(0박은 `당일치기`), 동행·스타일은 `constants/companions.ts` 라벨, 이동수단 `자동차`·`대중교통`, 우선순위 `PRIORITY_LABELS`, 머무는 시간 `formatMinutesDuration`, 빈 값은 `정하지 않음`(머무는 시간만 `기본`). 행 순서는 지역 → 날짜 → 동행 → 스타일 → 이동수단 → 첫째 날 출발 → 바구니 → 항목별 우선순위·머무는 시간(바구니 순서).
- [ ] **Step 4: 통과 확인** Expected: PASS
- [ ] **Step 5: 커밋한다** `feat(app): 담이 변경 전후 스냅숏과 차이 계산 추가`

### Task 5: 적용과 되돌리기

**Files:**
- Modify: `app/hooks/useBasket.ts`, `app/contexts/AppStateContext.tsx`, `app/hooks/useDamiChat.ts`
- Test: `app/hooks/useDamiChat.test.ts`

**Interfaces:**
- Consumes: Task 3 step, Task 4 함수.
- Produces (`useBasket`): `replaceItems(items: BasketItem[]): Promise<void>` — `persist`로 항목 목록만 통째로 바꾼다.
- Produces (컨텍스트): `restoreDamiSnapshot(s: DamiSnapshot): Promise<void>` — `setSelectedRegions`, 날짜는 원시 `setTripDate`(날짜 변경 핸들러가 아니라서 시작 시각을 비우지 않음), `setDayStartTimesByDay`, `setCompanion`, `setStylePrefs`, `setTravelModes`, `replaceItems`.
- Produces (`useDamiChat`):
  - 메시지 종류 `{ role: 'dami-change'; id: number; rows: DamiChangeRow[]; before: DamiSnapshot; after: DamiSnapshot; undoable: boolean; undone: boolean }`.
  - 이벤트 `{ type: 'change'; epoch; message }`, `{ type: 'undone'; id }`.
  - `latestChange(messages)`: 마지막 `dami-change`이고 그 뒤에 사용자 말풍선이 없을 때만 돌려준다(`lastRetryBubble`과 같은 방식).
  - 훅 반환에 `undo(message): Promise<'done' | 'changed'>`.
  - `DamiApplyDeps`에 `setDayStartTimesByDay`, `updateItemPriority`, `updateItemStayMinutes`, `itemIdByContentId`, `snapshot: DamiSnapshot`을 더한다. `applyDamiReply`는 `{ bubble: DamiLocalMessage | null; change: { before; after } | null }`을 돌려준다.

- [ ] **Step 1: 실패하는 테스트를 쓴다**
  - `apply_tripDateThenDepartTime_keepsOnlyNewTime`: 시작 시각 `{1:'09:00', 2:'08:00'}`, actions `[SET_TRIP_DATE, SET_DEPART_TIME 10:00]` → `setDayStartTimesByDay` 마지막 호출 인자가 `{1:'10:00'}`.
  - `apply_priorityAndStay_useItemIds`: `itemIdByContentId {A:'itemA'}` → `updateItemPriority('itemA','must')`, `updateItemStayMinutes('itemA',120)`. 바구니에 없는 id는 부르지 않는다.
  - `apply_returnsChange_whenStateChanged` / `apply_noChange_returnsNull`(같은 값으로 바꾸는 action뿐이면 카드 없음).
  - `apply_regionCancelled_noChange`, `apply_failure_noChange`(기존 말풍선은 그대로).
  - `undo_restoresBefore`: 현재 상태가 `after`와 같으면 `restoreDamiSnapshot(before)`를 부르고 `'done'`.
  - `undo_whenStateChangedAfterCard_refuses`: 현재 상태가 `after`와 다르면 복원하지 않고 `'changed'`.
  - `latestChange_hiddenAfterUserMessage`.
- [ ] **Step 2: 실패 확인** Run: `bun run test:run hooks/useDamiChat.test.ts` Expected: FAIL
- [ ] **Step 3: 구현한다**
  - 적용 루프는 지역 확인 뒤 `snapshot`을 출발점으로 `nextSnapshot`을 step마다 굴린다. `departTime` step은 굴린 스냅숏의 `dayStartTimesByDay`로 `setDayStartTimesByDay`를 부른다(턴 시작 때 읽은 옛 값을 쓰지 않는다). `addPlaces`는 지역으로 거른 뒤 실제로 담은 Content를 `nextSnapshot`에 넘긴다.
  - 차이 행이 없으면 change는 null. 지역 확인 취소·적용 실패면 change는 null.
  - `run`은 change가 있으면 `{ role:'dami-change', rows: diffSnapshots(...), undoable: canUndo(...), undone:false, ... }`을 `reply` 다음에 붙인다. 지역 장소 거름 말풍선이 있으면 그 뒤에 붙는다.
  - `undo`는 `pending` 중에는 아무것도 하지 않는다. 현재 컨텍스트로 스냅숏을 떠 `sameSnapshot(current, after)`일 때만 복원하고 `undone` 이벤트를 보낸다.
- [ ] **Step 4: 통과 확인** (Step 2 명령, 그리고 `bunx tsc --noEmit`) Expected: PASS
- [ ] **Step 5: 커밋한다** `feat(app): 담이 세부 편집 적용과 마지막 변경 되돌리기`

### Task 6: 변경 카드 UI와 바구니에서 보기

**Files:**
- Create: `app/components/dami/DamiChangeCard.tsx`
- Modify: `app/components/dami/DamiChat.tsx`, `app/screens/HomeContent.tsx`, `app/navigation/MainTabNavigator.tsx`
- Test: 카드 표시 규칙이 순수 함수로 남으면 `app/components/dami/damiCardRules.ts`에 더하고 `damiPlaceCard.test.ts` 옆에 테스트를 둔다

**Interfaces:**
- Consumes: Task 5의 `dami-change` 메시지, `latestChange`, `undo`.
- Produces: `DamiChat`·`HomeContent` prop `onOpenBasket: () => void`. 탭 화면에서 `navigation.navigate('Basket')`.

- [ ] **Step 1: 실패하는 테스트를 쓴다** `changeCardFooter(message, { isLatest, pending })` → `'buttons'` | `'undone'` | `'stayLimit'` | `'none'`.
  - 최신이고 되돌릴 수 있으면 `'buttons'`(되돌리기는 `pending`이면 비활성), `undone`이면 `'undone'`, `undoable`이 false면 `'stayLimit'`, 최신이 아니면 `'none'`(`바구니에서 보기`만 남김).
- [ ] **Step 2: 실패 확인** Run: `bun run test:run components/dami` Expected: FAIL
- [ ] **Step 3: 구현한다**
  - 카드: 제목 `이렇게 바꿨어요`, 행마다 `라벨` + `이전 → 이후`(이전 값은 흐린 색). 기존 `COLORS`·`FONT` 토큰과 `DamiBubble`의 여백을 쓴다.
  - `undo`가 `'changed'`를 돌려주면 카드 아래 `그 뒤로 바뀐 것이 있어 되돌릴 수 없어요.`를 보인다.
  - 버튼 접근성 라벨: `바구니에서 보기`, `되돌리기`.
- [ ] **Step 4: 통과 확인** `bun run test:run`, `bunx tsc --noEmit`, 바꾼 파일 `bunx biome check` Expected: PASS
- [ ] **Step 5: 커밋한다** `feat(app): 담이 변경 카드와 바구니에서 보기 추가`

### Task 7: 문서와 전체 확인

**Files:**
- Modify: `.agents/docs/product/key-usage-flow.md`, `.agents/docs/product/key-features.md`

- [ ] **Step 1:** 두 문서의 담이 흐름에 "말로 우선순위·머무는 시간·첫째 날 출발 시각 바꾸기, 변경 카드와 마지막 변경 되돌리기(머무는 시간을 기본으로 되돌리는 것은 안 됨)"를 더한다. 커밋 `docs: 담이 말로 세부 편집 흐름 반영`.
- [ ] **Step 2: 전체 확인**
  - `cd server && JAVA_HOME=~/.jdks/openjdk-21.0.2 ./gradlew test` → Testcontainers 6개 말고 모두 통과.
  - `cd app && bunx tsc --noEmit && bun run test:run && bunx biome check .` → 통과.
  - `cd client && bun run test` → 통과(바뀐 것 없음, 이슈 완료 조건).
- [ ] **Step 3: 실제 Haiku 확인 (머지 뒤)** 로컬에는 키와 DB가 없다. `main` 머지로 운영에 배포된 뒤 `bash server/scripts/dami-scenarios.sh https://api.pick-trip.app`의 5a·5b·5c 결과를 PR 댓글로 남긴다.
