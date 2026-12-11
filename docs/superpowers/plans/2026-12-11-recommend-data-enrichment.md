# 추천 근거 데이터 보강 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `ContentDetail`의 `walkingLevel`·`indoorOutdoor`·`familyTags`를 규칙 + 보정 CSV로 채우고, 콘텐츠·축제 수집을 매일 증분으로 돌리며, 추천이 쓸 조회 메서드와 ADR을 남긴다.

**Architecture:** 순수 규칙(`ContentTraitRules`)과 보정 로더(`ContentTraitOverrides`)를 `ContentTraitService`가 합쳐 수집 트랜잭션 안에서 `ContentDetail.updateTraits(...)`로 저장한다. 수집은 실행 전체가 공유하는 `DetailCallBudget`으로 상세 호출을 제한하고, `modifiedtime`이 같은 콘텐츠는 상세 호출을 건너뛴다. `ContentSyncScheduler`에 매일 수집 메서드를 추가한다.

**Tech Stack:** Java 21, Spring Boot 4, Spring Data JPA, JUnit 5 + Mockito + AssertJ, Testcontainers(MySQL).

**Spec:** `docs/superpowers/specs/2026-12-11-recommend-data-enrichment-design.md`

## Global Constraints

- Entity에 `@Setter`/`@Data` 금지. 값 변경은 의도가 드러나는 메서드로.
- 외부 API(TourAPI) 호출은 반드시 `FeignException`을 잡고, 실패 시 기존 데이터를 유지하며 로그를 남긴다.
- DB 컬럼 삭제·타입 변경 금지. 이 계획은 마이그레이션이 없다(`familyTags`는 기존 `content_detail_family_tags`에 enum 이름 문자열로 저장).
- 기존 API 응답 구조 변경 금지. 실시간 조회(`TourApiContentAdapter`) 변경 금지.
- 테스트: Given/When/Then, 메서드명 영문 camelCase, `@DisplayName` 한국어, AssertJ.
- 공통 패키지 이름은 `gloal`이다.
- 커밋 메시지: `<type>(scope): 한국어 제목`, 푸터 `#<이슈 번호>`.
- 서버 패키지 루트: `server/src/main/java/travel_agency/pick_trip` (아래 `{main}`), 테스트 루트 `server/src/test/java/travel_agency/pick_trip` (아래 `{test}`).
- 상세 호출 상한 단위는 **API 호출 수**다. 콘텐츠 1건 = 3콜(common·intro·image). 기본 600콜 ≈ 콘텐츠 200건/실행.

## Review Focus

1. 쿼터 소진(모든 상세 호출이 `FeignException`) → 예산이 성공이 아니라 **시도**로 줄어 루프가 상한에서 멈춘다. (Task 6 테스트 `stopsDetailCallsWhenBudgetExhaustedEvenIfCallsFail`)
2. 상세 `common`이 null로 온 새 콘텐츠 → 저장하지 않는다. 기존 콘텐츠는 `modifiedTime`을 갱신하지 않아 다음 실행에서 다시 받는다. (Task 6 `doesNotSaveNewContentWhenCommonMissing`, `keepsModifiedTimeWhenCommonMissing`)
3. 유모차·주차 문구 "불가능", "없음", "가능(유료)" → 부정어가 먼저 판정된다. (Task 2 표 테스트)
4. 보정으로 `walkingLevel=HARD`가 된 곳 → 규칙이 붙였을 `SENIOR_FRIENDLY`가 남지 않는다. (Task 4 `seniorTagFollowsOverriddenWalkingLevel`)
5. 목록 `totalCount`가 페이지 크기의 배수이거나 빈 페이지가 오는 경우 → 무한 루프 없이 끝난다. (Task 6 `readsAllPagesUntilTotalCount`, Task 7 `readsAllFestivalPages`)

---

### Task 0: 이슈·브랜치

- [ ] **Step 1:** `.github/ISSUE_TEMPLATE/task.md` 형식으로 이슈 생성. 제목 `[Task] 추천 근거 데이터 보강: 검수 필드 적재와 정기 수집`, 라벨 `task`, `server`. 본문은 설계 문서의 목표·완료 조건을 옮긴다.
- [ ] **Step 2:** `git branch feat/<N> origin/main` 후 현재 worktree에서 `git switch -c feat/<N>-work feat/<N>`. 설계 문서·계획 문서를 `docs(server): ...`로 첫 커밋.

---

### Task 1: 유모차 매핑 보완 (문화시설·레포츠)

**Files:**
- Modify: `{main}/domain/content/client/dto/TourApiDetailIntroResponse.java`
- Modify (위치 생성자 갱신): `{test}/domain/content/client/dto/TourApiDetailIntroResponseTest.java`, `{test}/domain/content/service/ContentCollectServiceTest.java` (`introResponse()`), `{test}/domain/content/adapter/TourApiContentMapperTest.java` (`new TourApiDetailIntroResponse.Item(` 2곳)

**Interfaces:**
- Produces: `Item`에 `chkbabycarriageculture`(14 블록 끝), `chkbabycarriageleports`(28 블록 끝) 필드 추가. `resolvedBabyCarriage()` = `firstNonBlank(chkbabycarriage, chkbabycarriageculture, chkbabycarriageleports, chkbabycarriageshopping)`.

- [ ] **Step 1:** `TourApiDetailIntroResponseTest`에 테스트 추가: `resolvedBabyCarriageReadsCultureField` (14 타입 `chkbabycarriageculture="있음"` → `"있음"`), `resolvedBabyCarriageReadsLeportsField` (28 타입 `"불가"` → `"불가"`). 팩터리 `culture(...)`·`leports(...)`에 유모차 인자 추가.
- [ ] **Step 2:** `cd server; .\gradlew.bat test --tests "*TourApiDetailIntroResponseTest"` → 컴파일 실패 확인.
- [ ] **Step 3:** 필드 2개 추가, `resolvedBabyCarriage()` 갱신, 주석에 타입별 필드명 기록. 필드명은 TourAPI 타입별 접미사 규칙(`culture`/`leports`/`shopping`)을 따른 것이며 실제 응답으로는 미검증임을 주석에 남긴다(`ignoreUnknown` 때문에 틀리면 조용히 null).
- [ ] **Step 4:** grep `new TourApiDetailIntroResponse.Item(`으로 나머지 생성자 호출을 모두 갱신 → 위 테스트 + `ContentCollectServiceTest` + `TourApiContentMapperTest` 통과.
- [ ] **Step 5:** 커밋 `feat(content): 문화시설·레포츠 유모차 대여 필드 매핑`.

---

### Task 2: 태그 enum과 규칙 계산

**Files:**
- Create: `{main}/domain/content/entity/FamilyTag.java`
- Create: `{main}/domain/content/service/ContentTraits.java`
- Create: `{main}/domain/content/service/ContentTraitRules.java`
- Test: `{test}/domain/content/service/ContentTraitRulesTest.java`

**Interfaces:**
- Produces:
  - `enum FamilyTag { STROLLER_OK, KID_FRIENDLY, SENIOR_FRIENDLY, PARKING }`
  - `record ContentTraits(WalkingLevel walkingLevel, IndoorOutdoor indoorOutdoor, Set<FamilyTag> familyTags)`
  - `final class ContentTraitRules` (정적 메서드만):
    - `static ContentTraits compute(String contentTypeId, String title, String lclsSystm1, String lclsSystm2, String chkBabyCarriage, String parking)` — `SENIOR_FRIENDLY`는 넣지 않는다.
    - `static Set<FamilyTag> withSeniorTag(WalkingLevel walkingLevel, Set<FamilyTag> tags)` — `EASY`이고 `PARKING`이 있으면 `SENIOR_FRIENDLY`를 더한 새 Set.
    - `static boolean isAvailable(String text)` — null/blank → false; "불가"·"없음"·"불능" 포함 → false; "가능"·"있음" 포함 → true; 그 외 false.

규칙(위에서부터 처음 맞는 것):
- `indoorOutdoor`: type `39`·`14` 또는 lcls2 ∈ {`VE06`,`VE07`,`VE09`} → `INDOOR`; lcls1 ∈ {`NA`,`EV`,`LS`} 또는 type `15`·`28` 또는 lcls2 = `VE03` → `OUTDOOR`; 그 외 `MIXED`.
- `walkingLevel`: type `39`·`14`·`38` 또는 lcls1 ∈ {`FD`,`SH`} → `EASY`; 제목이 HARD 키워드에 맞으면 `HARD`; 그 외 `MODERATE`.
  - HARD 키워드: 괄호 부분을 뺀 제목이 `산`으로 끝남, 또는 `산성`·`계곡`·`폭포`·`등산`·`둘레길`·`숲길` 포함.
  - `// shortcut: 신분류 코드표(lclsSystmCode2)를 저장소에서 확인할 수 없어 제목 키워드로 HARD를 판정한다. 코드표를 확인하면 분류 코드 기준으로 바꾼다.` 주석을 남긴다. 산지 사찰은 판정하지 않는다(`MODERATE`, 보정 파일로).
- `familyTags`: `isAvailable(chkBabyCarriage)` → `STROLLER_OK`; `isAvailable(parking)` → `PARKING`; lcls1 = `EX` 또는 `LS`, 또는 lcls2 = `VE02`, 또는 type `28` → `KID_FRIENDLY`.

- [ ] **Step 1:** `ContentTraitRulesTest` 작성 (`@ParameterizedTest` + `@CsvSource` 권장):
  - `restaurantIsIndoorEasy`: ("39","맛집",null,null,null,null) → `INDOOR`, `EASY`, 태그 없음
  - `museumByLclsIsIndoor`: ("12","박물관","VE","VE07",...) → `INDOOR`
  - `natureIsOutdoorModerate`: ("12","회룡포","NA","NA05",...) → `OUTDOOR`, `MODERATE`
  - `mountainTitleIsHard`: ("12","소백산(국립공원)","NA",...) → `HARD`; ("12","쌍계사 불일폭포","NA",...) → `HARD`
  - `festivalIsOutdoor`: ("15","산수유축제",null,null,...) → `OUTDOOR`, `MODERATE` (제목 끝이 "산"이 아니면 HARD 아님)
  - `foodTypeBeatsHardKeyword`: ("39","지리산",...) → `EASY`
  - `themeParkIsMixedKidFriendly`: ("12","테마파크","VE","VE02",...) → `MIXED`, `KID_FRIENDLY`
  - `isAvailable` 표: "가능"→true, "있음"→true, "불가"→false, "불가능"→false, "없음"→false, "가능(유료)"→true, null→false, ""→false, "문의"→false
  - `withSeniorTag`: (EASY,{PARKING}) → {PARKING,SENIOR_FRIENDLY}; (HARD,{PARKING}) → {PARKING}; (EASY,{}) → {}
- [ ] **Step 2:** 실행 → 컴파일 실패 확인.
- [ ] **Step 3:** 위 시그니처·규칙대로 구현.
- [ ] **Step 4:** `.\gradlew.bat test --tests "*ContentTraitRulesTest"` 통과.
- [ ] **Step 5:** 커밋 `feat(content): 검수 필드 규칙 계산 추가`.

---

### Task 3: 보정 CSV 로더

**Files:**
- Create: `server/src/main/resources/content-traits/overrides.csv` (머리글 한 줄: `contentId,walkingLevel,indoorOutdoor,familyTags,note`)
- Create: `{main}/domain/content/service/ContentTraitOverrides.java`
- Test: `{test}/domain/content/service/ContentTraitOverridesTest.java`

**Interfaces:**
- Produces:
  - `@Component class ContentTraitOverrides` — 기본 생성자에서 `classpath:content-traits/overrides.csv`를 UTF-8로 읽는다. 파일이 없거나 읽기 실패 시 경고 로그 후 빈 맵(부팅을 막지 않음).
  - `static ContentTraitOverrides fromLines(List<String> lines)` (테스트용, 첫 줄은 머리글로 건너뜀)
  - `Optional<Override> find(String contentId)`
  - `record Override(WalkingLevel walkingLevel, IndoorOutdoor indoorOutdoor, Set<FamilyTag> familyTags)` (ContentTraitOverrides 안의 중첩 record). 각 필드 null = 규칙 사용. `familyTags` 칸이 `-`이면 빈 Set.
- 파싱: `split(",", -1)`로 앞 4칸만 쓰고 나머지는 메모. 빈 줄·`#` 시작 줄 무시. enum 이름이 틀린 행은 `log.warn` 후 그 행 전체를 건너뜀. `familyTags`는 `;` 구분. `// shortcut: 따옴표로 감싼 CSV 칸은 지원하지 않는다. 메모에 쉼표가 있어도 앞 4칸만 읽으므로 문제없다.`

- [ ] **Step 1:** 테스트: `parsesFullRow`("126508,HARD,OUTDOOR,PARKING;KID_FRIENDLY,계단 많음" → 세 값), `blankCellsMeanUseRule`("1,,INDOOR,," → walking null, tags null), `dashClearsTags`("1,,,-," → 빈 Set), `skipsRowWithUnknownEnum`("1,VERY_HARD,,," → `find("1")` empty, 다른 행은 읽힘), `noteMayContainCommas`("1,EASY,,,a,b,c" → EASY), `defaultResourceLoadsHeaderOnly`(`new ContentTraitOverrides().find("x")` empty).
- [ ] **Step 2:** 실패 확인 → **Step 3:** 구현 → **Step 4:** `--tests "*ContentTraitOverridesTest"` 통과.
- [ ] **Step 5:** 커밋 `feat(content): 검수 값 보정 CSV 로더 추가`.

---

### Task 4: 검수 값 적용 (`ContentDetail.updateTraits` + `ContentTraitService.applyTraits`)

**Files:**
- Modify: `{main}/domain/content/entity/ContentDetail.java` (메서드 추가, 클래스 주석의 "이슈 A에서는 컬럼만 정의" 갱신)
- Modify: `{main}/domain/content/entity/IndoorOutdoor.java`, `WalkingLevel.java` (주석만: "규칙 + 보정 CSV로 채운다")
- Create: `{main}/domain/content/service/ContentTraitService.java`
- Test: `{test}/domain/content/service/ContentTraitServiceTest.java`

**Interfaces:**
- Consumes: Task 2 `ContentTraitRules`, Task 3 `ContentTraitOverrides`.
- Produces:
  - `ContentDetail#updateTraits(WalkingLevel walkingLevel, IndoorOutdoor indoorOutdoor, Set<FamilyTag> familyTags, LocalDateTime dataVerifiedAt)` — `familyTags`는 기존 Set을 `clear()` 후 enum `name()`으로 채운다(컬렉션 참조 교체 금지).
  - `@Service @RequiredArgsConstructor class ContentTraitService(ContentTraitOverrides overrides, ContentDetailRepository contentDetailRepository)` — repository는 Task 5에서 쓰지만 생성자는 여기서 확정.
  - `void applyTraits(TravelContent content, String lclsSystm1, String lclsSystm2)` — 호출자의 트랜잭션 안에서 부른다. 순서:
    1. `content.getDetail()`이 null이면 `ContentDetail.builder().build()`를 만들어 `content.assignDetail(...)`.
    2. `rules = ContentTraitRules.compute(content.getContentTypeId(), content.getTitle(), lcls1, lcls2, detail.getChkBabyCarriage(), detail.getParking())`
    3. 보정이 있으면 필드 단위 덮어쓰기. 최종 태그: 보정 태그가 있으면 그대로, 없으면 `withSeniorTag(최종 walkingLevel, rules.familyTags())`.
    4. `dataVerifiedAt`: 보정 있음 → 기존 값이 null이면 `LocalDateTime.now()`, 아니면 기존 값 유지; 보정 없음 → null.
    5. `detail.updateTraits(...)`.

- [ ] **Step 1:** 테스트(Mockito, `ContentTraitOverrides.fromLines`로 실제 인스턴스 사용, `TravelContent.builder()`로 콘텐츠 생성):
  - `appliesRuleValuesWithoutOverride`: 음식점(39) → `INDOOR`/`EASY`, `dataVerifiedAt` null
  - `createsDetailWhenMissing`: detail 없는 콘텐츠 → 적용 후 `getDetail()` not null, 값 채워짐
  - `overrideWinsPerField`: 보정 `HARD,,` → walking `HARD`, indoor는 규칙값 유지, `dataVerifiedAt` not null
  - `seniorTagFollowsOverriddenWalkingLevel`: 규칙상 `EASY`+주차 가능 콘텐츠에 보정 `HARD` → 태그에 `SENIOR_FRIENDLY` 없음
  - `keepsFirstVerifiedAt`: 두 번 적용 → `dataVerifiedAt` 동일
  - `clearsVerifiedAtWhenOverrideRemoved`: 보정 있는 인스턴스로 적용 후, 빈 보정 인스턴스의 서비스로 재적용 → null
- [ ] **Step 2:** 실패 확인 → **Step 3:** 구현 (Task 5의 `ContentDetailRepository`를 이 Task에서 빈 인터페이스로 먼저 만든다: `interface ContentDetailRepository extends JpaRepository<ContentDetail, String>`, 위치 `{main}/domain/content/repository/`) → **Step 4:** `--tests "*ContentTraitServiceTest"` 통과.
- [ ] **Step 5:** 커밋 `feat(content): 규칙과 보정을 합쳐 검수 값 적용`.

---

### Task 5: 추천용 조회 `findTraits`

**Files:**
- Modify: `{main}/domain/content/service/ContentTraitService.java`
- Test: `{test}/domain/content/service/ContentTraitServiceFindTest.java` (`@DataJpaTest` + `@AutoConfigureTestDatabase(replace = NONE)` + `@Testcontainers` MySQL 8.4 + `@Import({ContentTraitService.class, ContentTraitOverrides.class})`, `TravelContentRepositoryTest` 패턴)

**Interfaces:**
- Produces: `@Transactional(readOnly = true) Map<String, ContentTraits> findTraits(Collection<String> contentIds)` — `contentDetailRepository.findAllById(ids)`를 트랜잭션 안에서 `ContentTraits`로 변환(태그 문자열 → `FamilyTag.valueOf`, 모르는 값은 버림). 빈 입력 → 빈 맵, DB에 없는 ID는 키 없음.

- [ ] **Step 1:** 테스트: `returnsTraitsForStoredIds`(콘텐츠 2건 + 1건은 detail에 태그 2개 저장, flush/clear 후 조회 → 두 키, 태그 Set 일치, LAZY 예외 없음), `omitsUnknownIds`("none" 포함 → 키 없음), `emptyInputReturnsEmptyMap`.
- [ ] **Step 2:** 구현. **Step 3:** Docker가 있는 환경에서 `--tests "*ContentTraitServiceFindTest"` 통과. 로컬에 Docker가 없으면 컴파일만 확인(`.\gradlew.bat compileTestJava`)하고 CI 결과로 확인한다고 PR에 적는다.
- [ ] **Step 4:** 커밋 `feat(content): 추천용 검수 값 일괄 조회 추가`.

---

### Task 6: 콘텐츠 수집 — 전체 페이지, 증분, 상한, 검수 값

**Files:**
- Create: `{main}/domain/content/service/DetailCallBudget.java`
- Modify: `{main}/domain/content/client/dto/TourApiListResponse.java` (`Item`에 `modifiedtime` 추가, 마지막 위치)
- Modify: `{main}/domain/content/service/ContentCollectService.java`
- Modify: `{test}/domain/content/service/ContentCollectServiceTest.java`, `{test}/domain/content/adapter/TourApiContentMapperTest.java` (`new TourApiListResponse.Item(` 갱신), `{main}`의 다른 `new TourApiListResponse.Item(` 호출(있으면) 갱신

**Interfaces:**
- Consumes: Task 4 `ContentTraitService#applyTraits(TravelContent, String, String)`.
- Produces:
  - `final class DetailCallBudget` — `DetailCallBudget(int maxCalls)`, `boolean tryConsume(int calls)`(남은 수가 `calls` 이상이면 차감 후 true), `int remaining()`.
  - `ContentCollectService` 생성자에 `ContentTraitService` 추가(마지막 인자).
  - `int collectRegion(Region region, DetailCallBudget budget)` — 기존 `collectRegion(Region)` 대체. 반환값: 상세를 받아 저장한 건수.

동작(목록 항목마다):
1. 페이지: `pageNo=1`부터 `getAreaBasedList(..., pageNo, 100)`. 항목이 비었거나 `pageNo * 100 >= totalCount`면 멈춤. 안전 상한 20페이지. 페이지별 실패/오류 응답은 그 타입의 나머지 페이지를 건너뜀(기존 로그 형식 유지).
2. `existing = travelContentRepository.findById(id)` (트랜잭션 밖).
3. `unchanged = existing.isPresent() && listItem.modifiedtime() != null && listItem.modifiedtime().equals(existing.get().getModifiedTime())`.
4. `!unchanged && budget.tryConsume(3)`이면 상세 3종 호출(기존 코드). `FeignException`이면 로그 후 5로.
5. 상세를 받았으면 트랜잭션에서 `persistContent`:
   - `common == null`이고 새 콘텐츠면 저장하지 않음(반쪽 행 금지).
   - `common != null`일 때만 `updateSourceData(..., modifiedTime = listItem.modifiedtime())`.
   - intro·이미지 반영(기존), `contentTraitService.applyTraits(content, listItem.lclsSystm1(), listItem.lclsSystm2())`, save. 저장했으면 count++.
6. 상세를 받지 않았고(unchanged·예산 부족·실패) `existing`이 있으면 트랜잭션에서 다시 조회해 `applyTraits` 후 save. 없으면 아무것도 하지 않음.

- [ ] **Step 1:** `listItem()` 헬퍼에 `modifiedtime` 인자(기본 `"20261201000000"`), `listResponse`에 `totalCount` 인자를 추가하고 기존 테스트의 `collectRegion(REGION)`을 `collectRegion(REGION, new DetailCallBudget(10_000))`으로 바꾼다. `ContentTraitService`는 `@Mock`.
- [ ] **Step 2:** 새 테스트:
  - `storesModifiedTimeFromListItem`: 저장된 콘텐츠의 `getModifiedTime()` = 목록 값
  - `skipsDetailCallsWhenModifiedTimeUnchanged`: `findById` → 같은 `modifiedTime`의 콘텐츠 → `getDetailCommon` 호출 없음(`never()`), `applyTraits` 1회
  - `stopsDetailCallsWhenBudgetExhaustedEvenIfCallsFail`: 항목 3개, `getDetailCommon`이 항상 `FeignException`, 예산 6 → `getDetailCommon` 정확히 2회
  - `doesNotSaveNewContentWhenCommonMissing`: 새 콘텐츠 + `getDetailCommon`이 빈 응답 → `save` 호출 없음
  - `keepsModifiedTimeWhenCommonMissing`: 기존(modifiedTime=null) + common 빈 응답 → 저장 후에도 `getModifiedTime()` null
  - `appliesTraitsToExistingContentWhenBudgetExhausted`: 예산 0, 기존 콘텐츠 → 상세 호출 없음, `applyTraits` 1회
  - `readsAllPagesUntilTotalCount`: totalCount 150 → `getAreaBasedList(..., 1, 100)`, `(..., 2, 100)` 호출, 3페이지 호출 없음; totalCount 100 → 2페이지 호출 없음
- [ ] **Step 3:** 실패 확인 → **Step 4:** 구현 → **Step 5:** `--tests "*ContentCollectServiceTest" --tests "*TourApiContentMapperTest"` 통과.
- [ ] **Step 6:** 커밋 `feat(content): 콘텐츠 수집을 증분·호출 상한·검수 값 적용으로 확장`.

---

### Task 7: 축제 수집 — 카테고리, 페이지, 검수 값

**Files:**
- Modify: `{main}/domain/content/service/FestivalCollectService.java`
- Modify: `{test}/domain/content/service/FestivalCollectServiceTest.java`

**Interfaces:**
- Consumes: Task 4 `applyTraits`.
- Produces: 생성자에 `ContentTraitService` 추가(마지막 인자). `collectFestivals(Region, String eventStartDate)` 시그니처 유지.

동작: 페이지를 Task 6과 같은 규칙으로 모두 읽는다(페이지마다 짧은 트랜잭션). `updateSourceData`의 category 인자를 `ContentCategory.FESTIVAL`로. save 전에 `contentTraitService.applyTraits(content, null, null)`.

- [ ] **Step 1:** 테스트: `newFestivalHasFestivalCategory`(새 축제 → `getCategory()` = `FESTIVAL`), `fillsCategoryOfExistingNullFestival`(기존 category null → `FESTIVAL`), `appliesTraitsToFestival`(`applyTraits(any(), isNull(), isNull())` 1회), `readsAllFestivalPages`(totalCount 150 → 2페이지).
- [ ] **Step 2:** 실패 확인 → **Step 3:** 구현 → **Step 4:** `--tests "*FestivalCollectServiceTest"` 통과.
- [ ] **Step 5:** 커밋 `fix(content): 새 축제 카테고리를 FESTIVAL로 적재하고 검수 값 적용`.

---

### Task 8: 매일 수집 스케줄

**Files:**
- Modify: `{main}/gloal/scheduler/ContentSyncScheduler.java`
- Modify: `server/src/main/resources/application.yaml` (`tour-api.collect.cron`, `tour-api.collect.max-detail-calls` 기본값과 한 줄 주석; 키가 없으면 섹션 추가)
- Modify: `{test}/gloal/scheduler/ContentSyncSchedulerTest.java`

**Interfaces:**
- Consumes: Task 6 `collectRegion(Region, DetailCallBudget)`, Task 7 `collectFestivals(Region, String)`.
- Produces:
  - 필드 `ContentCollectService`, `FestivalCollectService` 추가(final, 생성자 주입).
  - `@Value("${tour-api.collect.max-detail-calls:600}") private int maxDetailCalls;` (non-final 필드 주입)
  - `@Scheduled(cron = "${tour-api.collect.cron:0 0 3 * * *}", zone = "Asia/Seoul") public void collectDaily()` — 예산 하나를 만들어 모든 지역 `collectRegion`을 `runStep`으로 → 이어서 모든 지역 `collectFestivals(region, 오늘(Asia/Seoul) yyyyMMdd)`을 `runStep`으로.

- [ ] **Step 1:** 테스트(`ReflectionTestUtils.setField(scheduler, "maxDetailCalls", 600)`):
  - `collectDailyRunsAllRegions`: 지역마다 `collectRegion(eq(region), any())`, `collectFestivals(eq(region), anyString())` 1회
  - `collectDailySharesOneBudget`: `ArgumentCaptor<DetailCallBudget>` → 캡처된 인스턴스가 모두 동일, `remaining()` = 600
  - `collectDailyIsolatesFailures`: 첫 지역 `collectRegion` 예외 → 나머지 지역·축제 계속 호출
  - `festivalDateIsTodayInSeoul`: 인자 = `LocalDate.now(ZoneId.of("Asia/Seoul")).format(BASIC_ISO_DATE)`
- [ ] **Step 2:** 실패 확인 → **Step 3:** 구현(클래스 주석에 매일 수집 추가) → **Step 4:** `--tests "*ContentSyncSchedulerTest"` 통과.
- [ ] **Step 5:** 커밋 `feat(scheduler): 콘텐츠·축제 매일 증분 수집 추가`.

---

### Task 9: ADR·문서

**Files:**
- Create: `docs/adr/server/0021-content-traits-rules-and-overrides.md` (README 형식: 이슈/결정/전제/제약/고려/논쟁)
- Modify: `docs/adr/README.md` (목록에 0021 행)
- Modify: `.agents/docs/server/tour-api-sync.md` (3.1 자체 검수 필드 설명 갱신, 5절에 매일 증분 수집·상한·보정 파일)

ADR 0021 결정에 넣을 내용(설계 문서 7절 그대로): 값 출처(규칙 + 보정 CSV, 보정 우선, 필드 단위), `dataVerifiedAt` 의미, 제목 키워드 HARD 판정(shortcut 이유), 추천 사용법(`ContentTraitService.findTraits` 1회 호출, 값 없으면 가감점 0 + `ContentCategory.isIndoor()` 대체), 조건별 반영 방향 표, 가중치는 추천 구현이 정함. 전제: 하루 1,000건 한도, 600콜 상한.

- [ ] **Step 1:** 작성. **Step 2:** 전체 테스트 `.\gradlew.bat test` (Docker 없으면 Testcontainers 테스트 실패/스킵 여부를 기록). **Step 3:** 커밋 `docs(server): 검수 필드 적재와 추천 반영 방법 ADR 추가`.
