# 담이 단계별 대화 — 서버 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 담이가 지역 → 장소 → 날짜 → 휴무 → 일정 순서로 한 답에 하나만 묻게 하고, 휴무는 서버가 날짜로 계산해 빠짐없이 알린다.

**Architecture:** 모델 답에 이번 턴의 action을 적용한 상태로 서버가 단계(`DamiStep`)를 하나 정한다. 그 단계에 맞지 않는 부품은 `DamiUiAssembler`가 버린다. 휴무는 일정 생성이 쓰는 `OperatingHoursParser`로 계산하고, 모델이 알리지 않으면 정해 둔 문장으로 바꾼다. 서버는 대화를 저장하지 않으므로, 앞에서 알렸는지는 `history`의 정해진 문구로 안다.

**Tech Stack:** Java 21, Spring Boot 4, Spring AI(Anthropic), Jackson 3, JUnit 5, Mockito, AssertJ

**Spec:** `docs/superpowers/specs/2026-12-26-dami-step-by-step-design.md` ("나누기" 1번만 다룬다)

**작업 위치:** 이슈를 만든 뒤 worktree `../picktrip-feat-<이슈>`, 브랜치 `feat/<이슈>`. 경로는 저장소 루트 기준이고, 아래 약칭을 쓴다. Gradle은 `server/`에서 돌린다.
- `M/` = `server/src/main/java/travel_agency/pick_trip/`
- `T/` = `server/src/test/java/travel_agency/pick_trip/`

## Global Constraints

- 응답 필드는 더하기만 한다. 더하는 것은 `step` 하나다. 요청 필드와 DB는 바꾸지 않는다.
- 모델 출력 스키마(`DamiModelReply`)에 필드를 더하지 않는다.
- 도구 호출 상한 6회는 그대로다. 휴무 확인용 도구를 새로 만들지 않는다.
- `missing`·`readyToPlan`의 계산은 바꾸지 않는다.
- 추천 API(`POST /api/v1/recommendations`)의 결과는 바꾸지 않는다.
- 담이는 콘텐츠 DB만 읽는다. TourAPI를 부르지 않는다. 모델 원문과 프롬프트는 로그에 남기지 않는다.
- 정해진 문구는 아래 철자 그대로 쓴다.
  - 정하는 말: `담은 곳으로 정할게`, `이걸로 정할게`
  - 장소 단계 칩: `이걸로 정할게`, `다른 곳도 볼래`
  - 휴무 단계 칩: `비슷한 곳으로 바꿔 줘`, `날짜를 바꿀래`, `그대로 둘래`
  - 그대로 둘 때 답의 첫 문장: `쉬는 곳은 그대로 둘게요.`
  - 바꾸지 못했을 때: `그곳은 지금 담을 수 없어요. 다른 곳을 찾아볼까요?`
- 테스트는 Given/When/Then과 한국어 `@DisplayName`을 쓴다(`.agents/rules/server/test-convention.md`).
- 커밋 형식은 `.claude/skills/git-convention/SKILL.md`를 따르고 푸터에 이슈 번호를 쓴다. **AI 서명·출처 표기(`Co-Authored-By`, `Claude-Session`, 세션 URL)는 넣지 않는다.** push는 지시가 있을 때만 한다.

## Review Focus

1. **두 곳을 담고 정하기 전에 다른 것을 물음**("주차 돼?"): 달력이 나오지 않고 장소 단계에 머문다. → Task 3 `twoPicksWithoutDeciding_staysOnPlaces`
2. **`그대로 둘래` 뒤에 이어지는 말**("10시에 출발할래"): 같은 휴무를 다시 묻지 않는다. → Task 2 `kept_afterNotice_true`
3. **쉬는 날 원문이 비었거나 읽을 수 없음**("매월 첫째 월요일", `null`): 연다고 보지 않고 확인 필요로 본다. → Task 1 `check_unreadableRestDate_unknown`
4. **정하는 버튼을 눌렀는데 모델이 또 추천함**: 추천 카드 대신 날짜 단계로 간다. → Task 3 `decidePhrase_beatsNewRecommendations`
5. **쉬는 곳을 바꾸는데 새 장소가 검증에서 버려짐**: 바구니에서 빼기만 하지 않는다. → Task 5 `swap_withRejectedPlace_keepsBasket`

## 파일 구조

| 파일 | 맡는 일 |
|---|---|
| `M/domain/dami/closed/TripPeriod.java` (새로) | 여행 기간과 그 기간을 말하는 문구 |
| `M/domain/dami/closed/DamiClosedDays.java` (새로) | 장소가 여행 날짜에 쉬는지 계산 |
| `M/domain/dami/closed/DamiClosedNotice.java` (새로) | 휴무를 알리는 문장, 알렸는지·그대로 두기로 했는지 판단 |
| `M/domain/dami/dto/response/DamiStep.java` (새로) | 단계 enum |
| `M/domain/dami/service/DamiStepResolver.java` (새로) | 단계를 정하는 순수 함수 |
| `DamiService`, `DamiUiAssembler`, `DamiTools`, `DamiActionValidator`, `DamiReadiness`, `ClaudeDamiClient`, `DamiMessageResponse` | 위를 잇는다 |

병렬 진행: Task 1·5는 서로 겹치지 않아 동시에 할 수 있다. 2는 1 뒤, 3은 단독, 4는 3 뒤, 6은 1 뒤, 7은 2 뒤, 8은 모두 끝난 뒤, 9는 마지막이다.

---

### Task 1: 여행 날짜에 쉬는지 계산하기

**Files:**
- Create: `M/domain/dami/closed/TripPeriod.java`, `M/domain/dami/closed/DamiClosedDays.java`
- Test: `T/domain/dami/closed/TripPeriodTest.java`, `T/domain/dami/closed/DamiClosedDaysTest.java`

**Interfaces:**
- Consumes: `OperatingHoursParser.parse(String useTime, String restDate, Set<LocalDate> holidays)`, `PublicHolidayService.findDates()`, `ContentDetailRepository.findAllById`, `TravelContentRepository.findAllById`
- Produces:
  - `record TripPeriod(LocalDate startDate, int nights)` — `List<LocalDate> dates()`, `String phrase()`, `static TripPeriod of(LocalDate startDate, Integer nights)`(하나라도 null이면 null)
  - `@Component DamiClosedDays` — `List<PlaceDays> check(Collection<String> contentIds, TripPeriod period)`(입력 순서 유지, DB에 없는 id는 뺀다), `Set<String> closedThroughout(Collection<String> contentIds, TripPeriod period)`
  - `record DamiClosedDays.PlaceDays(String contentId, String title, Status status, List<LocalDate> closedOn, String restDate)`, `enum Status { OPEN, SOME_CLOSED, ALL_CLOSED, UNKNOWN }`
  - `period`가 null이면 `check`는 `status=null`, `closedOn=[]`로 이름과 `restDate`만 준다. `restDate`는 HTML 태그를 지우고 `DamiText.flatten`한 40자까지의 원문이고 없으면 null이다.

- [ ] **Step 1: `TripPeriodTest`를 쓴다**

```java
assertThat(new TripPeriod(LocalDate.of(2027, 1, 11), 0).phrase()).isEqualTo("1월 11일에");
assertThat(new TripPeriod(LocalDate.of(2027, 1, 11), 1).phrase()).isEqualTo("1월 11일과 12일 모두");
assertThat(new TripPeriod(LocalDate.of(2027, 1, 11), 2).phrase()).isEqualTo("1월 11일부터 13일까지 모두");
assertThat(new TripPeriod(LocalDate.of(2027, 1, 31), 1).phrase()).isEqualTo("1월 31일과 2월 1일 모두");
assertThat(TripPeriod.of(LocalDate.of(2027, 1, 11), null)).isNull();
```

- [ ] **Step 2: `DamiClosedDaysTest`를 쓴다.** 저장소와 `PublicHolidayService`는 mock이다. 2027-01-11은 월요일이다.

| 테스트 | restDate / useTime | 기간 | 기대 |
|---|---|---|---|
| `check_closedEveryDay_allClosed` | `매주 월요일` | 1/11 당일치기 | `ALL_CLOSED`, `closedOn=[1/11]` |
| `check_closedOneDay_someClosed` | `매주 월요일` | 1/11 1박 | `SOME_CLOSED`, `closedOn=[1/11]` |
| `check_noRestDay_open` | `연중무휴` | 1/11 1박 | `OPEN` |
| `check_alwaysOpenHours_open` | `null` / `상시개방` | 1/11 1박 | `OPEN` |
| `check_unreadableRestDate_unknown` | `매월 첫째 월요일`, `null`, `""` (useTime `09:00~18:00`) | 1/11 1박 | 모두 `UNKNOWN` |
| `check_publicHoliday_closed` | `공휴일`, 공휴일 목록에 2027-01-01 | 1/1 당일치기 | `ALL_CLOSED` |
| `check_festivalOutsidePeriod_allClosed` | 축제 `20270501`~`20270505` | 1/11 1박 | `ALL_CLOSED` |
| `check_festivalInsidePeriod_open` | 축제 `20270101`~`20270131`, restDate null | 1/11 1박 | `OPEN` |
| `check_festivalWithoutPeriod_unknown` | 축제, 기간 null | 1/11 1박 | `UNKNOWN` |
| `check_noDetailRow_unknown` | 상세 행 없음 | 1/11 1박 | `UNKNOWN` |
| `check_withoutPeriod_onlyRestDate` | `매주 월요일<br>` | null | `status=null`, `restDate="매주 월요일"` |

- [ ] **Step 3: 실패를 확인한다.** Run: `./gradlew test --tests '*TripPeriodTest' --tests '*DamiClosedDaysTest'` → 컴파일 실패
- [ ] **Step 4: 구현한다.** 판단 순서는 다음과 같다.
  1. 축제(`ContentCategory.FESTIVAL`)는 기간(`yyyyMMdd`)이 없으면 `UNKNOWN`, 있으면 기간 밖의 날을 쉬는 날로 본다. 기간 안이고 `restDate`를 읽을 수 없으면 `OPEN`이다.
  2. `parse("", restDate, holidays).parsed()`가 true면 쉬는 날을 아는 것이다. 각 날짜에 `isClosedOn`을 쓴다.
  3. `restDate`가 비었고 `parse(useTime, "", holidays)`가 `parsed() && !hasHours()`면 늘 여는 곳이라 `OPEN`이다.
  4. 나머지는 `UNKNOWN`이다.
- [ ] **Step 5: 통과를 확인한다.** Step 3의 명령 → PASS
- [ ] **Step 6: 커밋** `feat(dami): 여행 날짜에 쉬는 장소 계산 추가`

### Task 2: 휴무를 알리는 문장과 알렸는지 판단

**Files:**
- Create: `M/domain/dami/closed/DamiClosedNotice.java`
- Test: `T/domain/dami/closed/DamiClosedNoticeTest.java`

**Interfaces:**
- Consumes: Task 1의 `TripPeriod`, `DamiHistoryTurn(user, dami, places)`
- Produces (모두 static)
  - `String KEEP_TEXT = "쉬는 곳은 그대로 둘게요."`, `String KEEP_MESSAGE = "그대로 둘래"`
  - `String text(List<String> titles, TripPeriod period)`
  - `boolean told(String title, TripPeriod period, String damiText)`
  - `boolean toldInHistory(String title, TripPeriod period, List<DamiHistoryTurn> history)`
  - `boolean kept(List<String> closedTitles, TripPeriod period, List<DamiHistoryTurn> history)`

- [ ] **Step 1: 테스트를 쓴다.** `P` = 2027-01-11 1박.

```java
assertThat(text(List.of("소수박물관"), P))
        .isEqualTo("소수박물관은 1월 11일과 12일 모두 쉬어요. 비슷한 곳으로 바꿀까요, 날짜를 옮길까요?");
assertThat(text(List.of("소수박물관", "선비촌"), P)).startsWith("소수박물관, 선비촌은 1월 11일과 12일 모두 쉬어요.");
assertThat(text(List.of("부석사"), P)).startsWith("부석사는 ");
assertThat(told("소수박물관", P, text(List.of("소수박물관"), P))).isTrue();
```

  - `told_someClosedSentence_false`: `"소수박물관은 월요일에 쉬니 둘째 날이 좋아요."` → false
  - `told_otherSentence_false`: `"소수박물관도 좋아요. 선비촌은 1월 11일과 12일 모두 쉬어요."`에서 소수박물관 → false
  - `told_otherPeriod_false`: 1박으로 알린 문장을 당일치기 기간으로 보면 false
  - `kept_afterNotice_true`: 기록이 [알림, `KEEP_TEXT` + 다른 말, 일반 답] → true
  - `kept_newClosedPlaceAfterKeep_false`: 그 뒤 닫힌 곳 이름이 하나 늘면 → false
  - `kept_noticeAfterKeep_false`: [알림, 그대로 두기, 새 알림] → false
  - `kept_withoutNotice_false`: 알림 없이 `KEEP_TEXT`만 있으면 → false
  - `kept_twice_countsEveryNotice`: [A 알림, 그대로 두기, B 알림, 그대로 두기]이고 지금 닫힌 곳이 A와 B → true

- [ ] **Step 2: 실패를 확인한다.** Run: `./gradlew test --tests '*DamiClosedNoticeTest'`
- [ ] **Step 3: 구현한다.** 문장은 `(?<=[요다까])[.!?]\s*|\n`으로 나눈다. 한 문장에 이름, `period.phrase()`, `쉬`나 `휴무`가 모두 있으면 알린 것이다. `kept`는 이 기간의 마지막 알림 뒤에 `KEEP_TEXT`가 있고, 지금 닫힌 곳이 모두 그 앞의 알림 가운데 하나에 있을 때 true다. 은/는은 이름 마지막 글자의 받침으로 고르고, 한글이 아니면 `은(는)`을 쓴다.
- [ ] **Step 4: 통과를 확인하고 커밋** `feat(dami): 휴무 안내 문장과 안내 여부 판단 추가`

### Task 3: 단계 정하기

**Files:**
- Create: `M/domain/dami/dto/response/DamiStep.java`, `M/domain/dami/service/DamiStepResolver.java`
- Modify: `M/domain/dami/service/DamiReadiness.java`(바구니 계산을 밖에서 쓰게 꺼낸다)
- Test: `T/domain/dami/service/DamiStepResolverTest.java`, `T/domain/dami/service/DamiReadinessTest.java`

**Interfaces:**
- Produces:
  - `enum DamiStep { REGION, PLACES, DATE, CLOSED, PLAN }`
  - `static Set<String> DamiReadiness.basketAfter(DamiTrip trip, List<DamiAction> validated)` — 순서를 지키는 집합. `compute`도 이것을 쓴다.
  - `static DamiStep DamiStepResolver.resolve(Input in)`
  - `record DamiStepResolver.Input(String message, boolean hasRegion, boolean hasDate, Set<String> basketIds, List<String> placeIds, Set<DamiActionType> actionTypes, Set<String> chosenParts, boolean closedPending, boolean keptNow)`
    - `chosenParts`는 모델이 고른 부품 이름, `closedPending`은 갈 수 없는 곳이 있고 그대로 두기로 하지 않았다는 뜻이다. `keptNow`는 이번 턴에 그대로 두기로 했다는 뜻이다.
  - `static boolean DamiStepResolver.isDecideMessage(String message)` — 앞뒤 공백과 끝의 마침표를 빼고 정하는 말 두 가지와 같은지
  - `static boolean DamiStepResolver.isDateChange(Input in)` — `hasDate`이고 `SET_TRIP_DATE`가 없으며, 메시지가 `날짜를 바꿀래`와 같거나 `chosenParts`에 `DatePicker`가 있고 `placeIds`가 없고 메시지가 정하는 말이 아니다

- [ ] **Step 1: 테스트를 쓴다.** 기본 입력은 지역 있음, 날짜 없음, 바구니 `{A,B}`, 나머지 비어 있음, 메시지 `안녕`이다.

| 테스트 | 바꾸는 입력 | 기대 |
|---|---|---|
| `noRegion_region` | 지역 없음, 추천 있음 | `REGION` |
| `newRecommendations_places` | 추천 `[C]` | `PLACES` |
| `recommendationsWithDatePicker_places` | 추천 `[C]`, 부품 `DatePicker` | `PLACES` |
| `onePick_places` | 바구니 `{A}`, 메시지 `담은 곳으로 정할게` | `PLACES` |
| `twoPicksWithoutDeciding_staysOnPlaces` | 없음 | `PLACES` |
| `decidePhrase_date` | 메시지 `담은 곳으로 정할게` | `DATE` |
| `decidePhrase_beatsNewRecommendations` | 같은 메시지, 추천 `[C]` | `DATE` |
| `modelDatePicker_date` | 부품 `DatePicker` | `DATE` |
| `decideWithDate_plan` | 날짜 있음, 메시지 `이걸로 정할게`, 부품 `DatePicker` | `PLAN` |
| `closed_beatsPlaces` | 날짜 있음, `closedPending`, 추천 `[C]` | `CLOSED` |
| `dateChange_beatsClosed` | 날짜 있음, `closedPending`, 부품 `DatePicker` | `DATE` |
| `dateChangePhrase_date` | 날짜 있음, `closedPending`, 메시지 `날짜를 바꿀래`, 추천 `[C]` | `DATE` |
| `swapShownAgain_plan` | 날짜 있음, 추천 `[B]`(바구니에 있음) | `PLAN` |
| `moreWithDate_places` | 날짜 있음, 추천 `[C]` | `PLACES` |
| `keptNow_beatsNewRecommendations` | 날짜 있음, `keptNow`, 추천 `[C]` | `PLAN` |

- [ ] **Step 2: 실패 확인.** Run: `./gradlew test --tests '*DamiStepResolverTest' --tests '*DamiReadinessTest'`
- [ ] **Step 3: 구현한다.** 판단 순서는 다음과 같다.

```
지역 없음 → REGION
isDateChange → DATE
closedPending → CLOSED
바구니 2곳 미만 → PLACES
정하는 말도 keptNow도 아니고 바구니에 없는 추천이 있음 → PLACES
날짜 있음 → PLAN
정하는 말이거나 DatePicker를 고름 → DATE
나머지 → PLACES
```

- [ ] **Step 4: 통과 확인 후 커밋** `feat(dami): 대화 단계 판단 추가`

### Task 4: 단계에 맞는 부품만 남기기

**Files:**
- Modify: `M/domain/dami/ui/DamiUiAssembler.java`
- Test: `T/domain/dami/ui/DamiUiAssemblerTest.java`, `T/domain/dami/ui/DamiUiConformanceTest.java`

**Interfaces:**
- Consumes: `DamiStep`
- Produces: `List<Map<String,Object>> assemble(List<ModelUiBlock> blocks, List<DamiPlace> places, DamiTripState state, DamiReadiness.Result readiness, StepUi stepUi)`, `record DamiUiAssembler.StepUi(DamiStep step, Integer askedNights, boolean dateChange, boolean allowAsk)`. 기존 `assemble` 두 개는 `DamiService`가 아직 쓰므로 그대로 두고 Task 8에서 지운다. 테스트 호출만 새 것으로 옮긴다.

- [ ] **Step 1: 테스트를 쓴다**
  - `assemble_keepsOnlyPartsOfStep`: 모델이 7종을 모두 고르고(비교는 유효한 두 곳) 준비가 됐을 때 남는 부품. `REGION`=[PlaceCard], `PLACES`=[PlaceCard, PlaceCompare], `DATE`=[DatePicker], `CLOSED`=[PlaceCard], `PLAN`=[PlanPreview, PrimaryButton]
  - `assemble_companionPicker_neverKept`: 모든 단계에서 없다. 기존 `assemble_companionPicker_*` 두 테스트는 이것으로 바꾼다.
  - `assemble_askDami_onlyInPlainAnswer`: `PLACES`에서 AskDami만 고르고 `allowAsk=true`면 남는다. PlaceCard와 함께면(앞뒤 순서와 상관없이) 빠진다. `allowAsk=false`면 빠진다. `REGION`·`DATE`·`CLOSED`·`PLAN`에서는 늘 빠진다. 남으면 `DamiService`가 칩을 비운다.
  - `assemble_datePicker_carriesAskedNights`: 날짜가 없고 `askedNights=1`이면 `/trip/nights`는 1, `/trip/startDate`는 null이다.
  - `assemble_datePicker_keptForDateChange`: 날짜가 있어도 `dateChange=true`면 남고 `/trip`에는 지금 날짜가 들어간다. `false`면 지금처럼 버린다.
  - `assemble_primaryButton_requiresReady`: 준비가 안 됐으면 버린다.
  - 5개 상한은 단계에 맞는 부품만 센다: `DATE`에서 [AskDami×2, PlaceCard×3, DatePicker] → [DatePicker]
- [ ] **Step 2: 실패 확인.** Run: `./gradlew test --tests '*DamiUiAssemblerTest' --tests '*DamiUiConformanceTest'`
- [ ] **Step 3: 구현한다.** 버린 이유 코드는 `wrongStep`이다. 단계 검사는 상한·중복 검사보다 먼저 한다.
- [ ] **Step 4: 통과 확인 후 커밋** `feat(dami): 단계에 맞지 않는 여행 부품 버리기`

### Task 5: 바꿀 곳을 담지 못하면 빼지 않기

**Files:**
- Modify: `M/domain/dami/service/DamiActionValidator.java`
- Test: `T/domain/dami/service/DamiActionValidatorTest.java`

**Interfaces:**
- Produces: `validate`의 시그니처는 그대로다. `ADD_PLACES`가 새 장소를 하나도 담지 못해 버려지면 같은 답의 `REMOVE_PLACE`도 버린다. 담으려던 id가 하나 이상이고 모두 이미 바구니에 있는 경우만 예외로, 빼기를 남긴다. 담으려던 id가 비어 있으면 담지 못한 것으로 본다.

- [ ] **Step 1: 테스트를 쓴다**
  - `swap_withRejectedPlace_keepsBasket`: 바구니 `[1,2]`, `REMOVE_PLACE [1]` + `ADD_PLACES [없는 id]` → 빈 목록
  - `swap_withInactivePlace_keepsBasket`: 비활성 장소도 같다.
  - `swap_withPlaceAlreadyInBasket_removes`: `REMOVE_PLACE [1]` + `ADD_PLACES [2]` → `REMOVE_PLACE [1]`만 남는다.
  - `swap_withEmptyAddIds_keepsBasket`: `ADD_PLACES []`면 빈 목록
  - `swap_valid_keepsBoth`: 둘 다 남고 순서는 `ADD_PLACES`, `REMOVE_PLACE`다(지금 순서).
- [ ] **Step 2: 실패 확인.** Run: `./gradlew test --tests '*DamiActionValidatorTest'`
- [ ] **Step 3: 구현한다.** 버린 이유는 `바꿀 장소를 담지 못함`으로 로그에 남긴다. 빼기가 버려지면 그 장소의 `SET_PRIORITY`·`SET_STAY_MINUTES`는 살아 있어야 하므로, 항목 편집을 거르기 전에 판단한다.
- [ ] **Step 4: 통과 확인 후 커밋** `fix(dami): 바꿀 곳을 담지 못하면 기존 장소도 빼지 않기`

### Task 6: 여행 내내 쉬는 곳은 추천에서 빼기

**Files:**
- Modify: `M/domain/dami/service/DamiTools.java`
- Test: `T/domain/dami/service/DamiToolsTest.java`

**Interfaces:**
- Consumes: `DamiClosedDays.closedThroughout`, `TripPeriod`, `TravelContentRepository.findByRegionAndDataStatus`, `findByDataStatusAndLatitudeBetweenAndLongitudeBetween`
- Produces:
  - 생성자 맨 뒤에 `DamiClosedDays closedDays, TripPeriod period`를 더한 것 하나를 새로 둔다. 기존 생성자 세 개는 `null, null`로 넘긴다(그러면 거르지 않는다).
  - `findPlaces(..., Boolean nearMap, String startDate, Integer nights)`. 새 인자의 설명: "이번 메시지에서 새로 말한 여행 시작일 yyyy-MM-dd. [지금 여행 상태]의 날짜를 쓰면 비운다", "이번 메시지에서 새로 말한 박 수".
  - `int callCount()` — 이번 턴에 부른 도구 수

- [ ] **Step 1: 테스트를 쓴다**
  - `findPlaces_excludesClosedThroughout`: 기간이 있고 `closedThroughout`이 `{9}`를 주면 `RecommendationCriteria.excludeContentIds()`가 모델이 준 `[3]`과 합쳐 `{3,9}`다. 개수를 자르기 전에 빠진다는 뜻이다.
  - `findPlaces_datesInMessage_overrideTrip`: `startDate="2027-01-11"`, `nights=1`이면 그 기간으로 `closedThroughout`을 부른다.
  - `findPlaces_invalidDate_usesTripPeriod`: `startDate="내일"`이면 요청의 기간을 쓴다.
  - `findPlaces_outOfRange_usesTripPeriod`: 지난 시작일, 박 수 `-1`·`31`은 쓰지 않는다. 오늘은 생성자의 `Clock`으로 서울 날짜를 구한다.
  - `findPlaces_onlyStartDate_usesTripNights`: 시작일만 오면 요청의 박 수를, 그것도 없으면 0박을 쓴다.
  - `findPlaces_withoutPeriod_doesNotCheck`: 기간이 없으면 `closedDays`를 부르지 않는다.
  - `findPlaces_nearMap_checksPlacesInBounds`: 지도 범위 안의 id로 부른다.
- [ ] **Step 2: 실패 확인.** Run: `./gradlew test --tests '*DamiToolsTest'`
- [ ] **Step 3: 구현하고 기존 테스트의 `findPlaces` 호출에 `null, null`을 더한다.** `RecommendationService`는 고치지 않는다.
- [ ] **Step 4: 통과 확인 후 커밋** `feat(dami): 여행 내내 쉬는 곳을 담이 추천에서 빼기`

### Task 7: 지시문과 휴무 정보 싣기

**Files:**
- Modify: `M/infra/ai/dami/ClaudeDamiClient.java`, `M/infra/ai/dami/DamiAiClient.java`, `M/infra/ai/dami/DamiModelReply.java`(부품 설명 문구만)
- Test: `T/infra/ai/dami/ClaudeDamiClientTest.java`, `T/infra/ai/dami/ClaudeDamiClientReplyTest.java`, `T/infra/ai/dami/DamiStructuredOutputTest.java`

**Interfaces:**
- Consumes: `DamiClosedDays.PlaceDays`, `TripPeriod`
- Produces:
  - `DamiAiClient.reply(DamiMessageRequest request, DamiTools tools, boolean withUi, ClosedInfo closed)`를 더한다. 기존 두 개는 `ClosedInfo.none()`으로 이것을 부르게 두고 Task 8에서 지운다.
  - `record DamiAiClient.ClosedInfo(TripPeriod period, List<PlaceDays> places)`, `static ClosedInfo ClosedInfo.none()`
  - `String buildUserPrompt(DamiMessageRequest request, ClosedInfo closed)`

- [ ] **Step 1: 프롬프트 테스트를 쓴다.** 바구니가 비면 `[바구니 휴무]` 절이 없다. 있으면 `[지금 여행 상태]` 바로 뒤에 온다.

```
[바구니 휴무] 1월 11일과 12일 모두
- 소수박물관: 갈 수 없음
- 소수서원: 월요일에 쉼
- 무섬마을: 확인 필요
- 부석사: 매일 엶
```

  날짜를 모르면 `[바구니 휴무] 날짜 미정` 아래에 `- 소수박물관: 쉬는 날 "매주 월요일"`을, 원문이 없으면 `쉬는 날 모름`을 쓴다. 이름과 원문은 `DamiText.flatten`을 거친다.

- [ ] **Step 2: 지시문 테스트를 쓴다**
  - `systemPrompt_doesNotAskCompanionOrTravelMode`: `동행이나 이동수단을 모르면 한 번만 묻습니다`와 `동행·날짜·이동수단 중 모르는 것을 묻고`가 없다. 기존 `systemPrompt_companionAskedOnce`를 이것으로 바꾼다.
  - `systemPrompt_listsStepsInOrder`: `[대화 순서]` 절에서 `지역`, `장소`, `날짜`, `휴무`, `일정`의 자리가 차례로 커진다.
  - `systemPrompt_fixesPhrases`: `담은 곳으로 정할게`, `이걸로 정할게`, `그대로 둘래`가 들어 있다.
  - `uiGuide_hasNoCompanionPicker`: `CompanionPicker`가 없다. `DamiModelReply.ModelUiBlock`의 `component` 설명에서도 지운다.
- [ ] **Step 3: 실패 확인.** Run: `./gradlew test --tests '*infra.ai.dami*'`
- [ ] **Step 4: 지시문을 고친다.** `SYSTEM_PROMPT`에 `[대화 순서]` 절을 넣고, 설계 문서의 "지시문" 절을 한 줄씩 옮긴다. 반드시 들어갈 내용은 다음과 같다.
  - 한 답에 질문은 하나다. 이번 메시지로 단계가 끝나면 바로 다음 단계의 질문만 한다. 다른 것을 물으면 그 답부터 한다.
  - 단계마다 묻는 말의 예. 장소 "이대로 정할까요, 더 알아볼까요?", 날짜 "언제 출발하세요?", 일정 "이대로 일정을 만들까요?"
  - 정한 것으로 보는 말과 `ADD_PLACES` 규칙, `담은 곳으로 정할게`에는 더 담지 않기, 여러 지역을 추천한 뒤에는 지역부터 묻기, 한 곳뿐이면 더 추천하기
  - "더 없어?"에는 이전 대화의 장소를 `excludeIds`에 넣기, 남은 곳이 없으면 없다고 말하기
  - 추천은 5곳까지, 지역을 고를 때는 지역마다 2곳
  - 박 수만 알면 날짜를 묻는 답에 `nights`만 채운 `SET_TRIP_DATE`를 내기
  - `[바구니 휴무]`의 "갈 수 없음"은 절 제목의 기간 문구를 그대로 넣어 "○○은 1월 11일과 12일 모두 쉬어요"라고 말하기. 하루만 쉬는 곳은 요일로 한 문장만, "확인 필요"는 이름 두 곳까지 묶어 한 문장만 말하기. 날짜 미정이었는데 이번에 정했으면 쉬는 날을 보고 같은 방식으로 말하기
  - 쉬는 곳을 바꿀 때는 `REMOVE_PLACE`와 `ADD_PLACES`를 함께 내기. 쉬는 곳이 여럿이고 어느 곳인지 모르면 묻기
  - 지역이 비었고 이전 대화에 이야기한 지역이 있으면 이어 갈지 묻기
  - 바구니에 담긴 곳이 있는 채 대화를 시작하면 한 번 말하기

  `UI_GUIDE`에서는 `CompanionPicker`를 지우고 `DatePicker`를 "장소를 정한 뒤 날짜를 물을 때, 또는 사용자가 새 날짜를 말하지 않고 날짜를 바꾸겠다고 할 때"로, `PlanPreview`·`PrimaryButton`을 "일정을 만들지 물을 때"로 바꾼다.
- [ ] **Step 5: 통과 확인 후 커밋** `feat(dami): 한 번에 하나씩 묻도록 지시문 바꾸기`

### Task 8: 한 턴에 잇기

**Files:**
- Modify: `M/domain/dami/service/DamiService.java`, `M/domain/dami/dto/response/DamiMessageResponse.java`
- Test: `T/domain/dami/service/DamiServiceTest.java`, `T/domain/dami/controller/DamiControllerTest.java`

**Interfaces:**
- Consumes: Task 1~7의 모든 것
- Produces: Task 4·7이 남긴 옛 `assemble`·`reply`를 지운다. `DamiMessageResponse`의 마지막 필드 `DamiStep step`(7개짜리 보조 생성자는 null). `DamiService` 생성자는 `DamiUiAssembler` 뒤에 `DamiClosedDays`를 받는다.

- [ ] **Step 1: 기존 테스트의 mock을 `aiClient.reply(any(), any(), anyBoolean(), any())`로 바꾸고, 아래 테스트를 쓴다.** `DamiClosedDays`는 mock이다.
  - `reply_decidePhrase_addsMissingDatePicker`: 바구니 2곳, 날짜 없음, 메시지 `담은 곳으로 정할게`, 모델 `ui=[]` → 조립기에 넘긴 blocks에 `DatePicker`가 하나 있고 `step=DATE`
  - `reply_dateChangePhrase_addsMissingDatePicker`: 날짜가 있고 메시지가 `날짜를 바꿀래`면 모델이 빠뜨려도 `DatePicker`가 하나 있고 `dateChange=true`
  - `reply_dateAndPlanSteps_clearPlaces`: `DATE`·`PLAN`에서 `places=[]`, `conditions=[]`
  - `reply_closedStep_dropsClosedPlaces`: 추천 가운데 `closedThroughout`에 든 곳은 `places`에서 빠진다.
  - `reply_unannouncedClosed_replacesTextWhenDateChanged`: 이번 턴에 `SET_TRIP_DATE`가 있고 모델 말에 휴무가 없으면 `text`는 `DamiClosedNotice.text(...)`와 같고 `mood=sad`, `step=CLOSED`
  - `reply_unannouncedClosed_replacesTextWhenBasketChanged`: 이번 턴에 `ADD_PLACES`로 쉬는 곳을 담았어도 같다.
  - `reply_unannouncedClosed_appendsOtherwise`: action이 없으면 `모델 말 + "\n" + 안내`
  - `reply_announcedClosed_keepsText`: 모델이 기간 문구로 알렸으면 그대로 둔다.
  - `reply_closedStep_suggestions`: 추천이 없으면 칩 세 개, 있으면 `날짜를 바꿀래`, `그대로 둘래`
  - `reply_keepMessage_prefixesTextAndGoesToPlan`: 기록에 알림이 있고 메시지가 `그대로 둘래` → `text`가 `KEEP_TEXT`로 시작하고 `step=PLAN`. 모델 말이 이미 그 문장으로 시작하면 두 번 넣지 않는다. 추천이 섞여 와도 `PLAN`이고 `places=[]`다.
  - `reply_keepMessageWithoutNotice_tellsFirst`: 갈 수 없는 곳이 있지만 알린 적이 없으면 `그대로 둘래`를 받아도 알리고 `CLOSED`에 머문다.
  - `reply_keepMessageWithoutClosed_ignored`: 갈 수 없는 곳이 없으면 `KEEP_TEXT`를 붙이지 않는다.
  - `reply_modelPlanPreviewAfterNotice_countsAsKeep`: 기록에 알림이 있고 모델이 `PlanPreview`를 고르고 바구니·날짜 action이 없으면 같다. 바구니 action이 있으면 `CLOSED`에 머문다.
  - `reply_failedSwap_saysSo`: 모델은 `REMOVE_PLACE`+`ADD_PLACES`를 냈는데 검증 결과에 둘 다 없으면 `text`는 바꾸지 못했다는 문구고, 담지 못한 곳은 `places`에서도 빠진다.
  - `reply_placesStep_fixedSuggestionsFirst`: 바구니와 이번에 추천한 한 지역 장소를 합쳐 2곳 이상이면 칩은 `이걸로 정할게`, `다른 곳도 볼래`, 모델의 첫 제안(같은 말이면 다음 것) 순서다. 이때 조립기의 `allowAsk=false`다. 2곳이 안 되면 모델의 제안을 그대로 쓴다.
  - `reply_nightsOnly_passedToAssembler`: `SET_TRIP_DATE`가 `startDate=null, nights="1"`이면 `askedNights=1`. `nights="45"`나 지난 시작일이 있으면 null
  - `reply_oldAppWithoutCatalog_stillGetsStep`: `supportedCatalogIds`가 없어도 `step`이 오고 `a2ui=[]`
  - 컨트롤러: JSON에 `"step":"PLACES"`가 있다.
- [ ] **Step 2: 실패 확인.** Run: `./gradlew test --tests '*domain.dami*'`
- [ ] **Step 3: 구현한다.** 순서는 다음과 같다.
  - 이번에 그대로 두기로 한 것(`keptNow`)은 갈 수 없는 곳이 하나 이상 있고 모두 기록에 알려져 있고, 메시지가 `그대로 둘래`이거나 모델이 바구니·날짜 action 없이 `PlanPreview`를 고른 때다.
  1. 요청의 날짜로 `TripPeriod`를 만들고, 바구니가 있으면 `check` 결과를 `ClosedInfo`로 넘긴다. 도구에도 같은 기간을 준다.
  2. 모델 답을 받아 지금처럼 장소·action·상태를 만든다.
  3. 적용 뒤의 기간과 `basketAfter`로 다시 `check`해 `ALL_CLOSED`인 곳을 모은다. `closedPending`은 그런 곳이 있고 `keptNow`도 `kept`도 아닌 것이다.
  4. 단계를 정한다. 그다음 `places`를 거르고, 부품을 조립하고, 말과 칩을 정한다. 말은 바꾸지 못함 → 휴무 안내 → 그대로 두기 순서로 처음 맞는 하나만 적용한다. 날짜나 바구니를 바꾼 action(`SET_TRIP_DATE`, `SET_REGION`, `ADD_PLACES`, `REMOVE_PLACE`)이 있으면 안내로 바꾸고, 없으면 덧붙인다. 휴무 안내는 `CLOSED` 단계에서 `toldInHistory`와 이번 말에 모두 없는 곳이 있을 때만 쓴다.

  턴이 끝나면 단계와 `tools.callCount()`만 info 로그로 남긴다(`담이 턴 step={} toolCalls={}`).

  휴무 계산이 예외를 던지면 경고만 남기고 휴무가 없는 것으로 답한다. 이미 쓴 하루 횟수를 버리지 않기 위해서다(`reply_closedCheckFails_stillAnswers`).
- [ ] **Step 4: 전체 테스트.** Run: `./gradlew test` → BUILD SUCCESSFUL
- [ ] **Step 5: 커밋** `feat(dami): 단계에 따라 답과 휴무 안내 정하기`

### Task 9: 실제 모델로 확인하고 문서 남기기

**Files:**
- Create: `server/scripts/dami-steps.sh`, `docs/adr/server/0034-dami-server-decides-step.md`
- Modify: `.agents/docs/server/api-endpoints.md`, `docs/adr/server/0033-dami-remembers-spoken-conditions.md`(달력을 빼는 규칙이 0034로 일부 바뀌었다는 한 줄)

- [ ] **Step 1: `dami-steps.sh [BASE_URL] [반복=10]`을 쓴다.** 되풀이하며 세는 일이 기존 `dami-scenarios.sh`(한 번씩 눈으로 봄)와 달라 파일을 나눈다. 비로그인 하루 20회 제한 때문에 대화마다 새 `X-Device-Id`를 쓰고, 동시에 4개 대화까지만 보낸다(전체 상한은 하루 1000회). 응답은 임시 폴더에 두고 끝나면 표로 센다. 시나리오는 다음과 같다.

| 이름 | 대화 |
|---|---|
| full | 설계 문서의 대화 예시 7턴(장소 이름은 응답에서 꺼낸다) |
| no-region | "경상도 쪽 추천해 줘" → "영주로 볼래" |
| date-first | "1월 11일에 영주 1박 2일" → "이걸로 정할게" |
| question | 두 곳을 담은 상태로 "주차 돼?" |
| keep | 갈 수 없는 곳이 있는 상태로 날짜 정하기 → "그대로 둘래" → "10시에 출발할래" |

  세는 것: 단계와 맞지 않는 부품 수, 물음표가 둘 이상인 답 수("A할까요, B할까요?"는 하나로 센다), 갈 수 없는 곳을 알리지 않은 답 수, 턴 시간의 중앙값·p90·최대. 도구 호출 수는 응답에 없으므로 서버 로그(Task 8)에서 센다.
- [ ] **Step 2: 로컬 서버(실제 Haiku)에 돌린다.** 통과 기준: 맞지 않는 부품 0, 알리지 않은 휴무 0, 질문이 둘 이상인 답은 시나리오마다 10번 중 1번 이하, 중앙값 3.9초와 p90 8.5초(ADR 0031)에서 20% 넘게 늘지 않음, 한 턴의 도구 호출은 5회 이하. 넘으면 `[대화 순서]` 문장을 고쳐 다시 돌린다. 숫자를 PR 본문에 적는다.
- [ ] **Step 3: `api-endpoints.md`의 담이 절에 `step`, 칩 규칙, `/trip/nights`만 오는 경우, `findPlaces`가 쉬는 곳을 뺀다는 내용을 적는다.** ADR 0034에는 결정(서버가 단계를 정한다), 버린 두 안, 휴무 안내를 문구로 판단하는 이유(서버가 대화를 저장하지 않는다), 한계("매주 월요일, 매월 마지막 화요일"처럼 섞인 원문은 매주 쉬는 날만 안다)를 적는다.
- [ ] **Step 4: 커밋** `test(dami): 단계별 대화 시나리오 추가`, `docs(dami): 단계 결정과 응답 필드 기록`
