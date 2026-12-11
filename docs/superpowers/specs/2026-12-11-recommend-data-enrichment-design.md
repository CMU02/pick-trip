# 추천 근거 데이터 보강: 검수 필드 채우기와 정기 적재

- 날짜: 2026-12-11
- 대상: server
- 상태: 초안 (승인 대기)
- 선행: `2026-12-10-auto-recommend-flow-design.md` (추천 바구니 흐름). 그 문서의 "다음 작업" 중 추천 데이터 보강이 이 문서다.

## 의도

추천 바구니(`POST /api/v1/recommendations`)는 1차로 콘텐츠 유형·카테고리·실내 여부·축제 기간만 쓴다. 그래서 "아이와 함께"(유모차), "걷기 적게", "부모님과 함께" 같은 조건은 추천이 보장하지 못한다. `ContentDetail`의 검수 필드(`walkingLevel`·`indoorOutdoor`·`familyTags`)가 컬럼만 있고 비어 있기 때문이다.

이 작업은 하동·영주·예천 콘텐츠에 이 값을 채우고, 콘텐츠 DB가 정기적으로 최신 상태를 유지하게 만들어, 추천 점수가 이 값을 쓸 수 있는 상태로 만든다.

## 목표

- 3개 지역 콘텐츠의 `walkingLevel`·`indoorOutdoor`·`familyTags`가 채워져 있다.
- 사람이 틀린 값을 고칠 수 있고, 고친 값은 다음 수집에 덮이지 않는다.
- 콘텐츠·축제 수집이 운영(prod)에서 정기적으로 돈다.
- 추천 API가 콘텐츠 ID 목록으로 검수 값을 한 번에 조회할 수 있다. 조건별 반영 방법은 ADR로 남긴다.
- 문화시설(14)·레포츠(28)의 유모차 대여 여부가 적재된다.
- 새로 적재되는 축제의 `category`가 `FESTIVAL`이다.

## 비목표

- 추천 API 코드 수정. 추천 API는 별도 작업에서 만들고 있다. 이 작업은 조회 메서드와 ADR까지만 제공하고, 점수 반영은 추천 작업(또는 그 후속)이 한다.
- 보정 파일의 초기 내용 채우기. 운영에서 첫 적재가 끝난 뒤 팀이 대표 장소부터 보정한다(사용자 결정). 이번에는 머리글만 있는 파일을 둔다.
- 관리자 화면·보정용 API.
- 실시간 조회 흐름(`TourApiContentAdapter`) 변경.
- `chkPet` 등 다른 필드의 타입별 매핑 보완.

## 반목표

- 수집이 TourAPI 하루 호출 한도를 다 써서 탐색·상세 같은 실시간 기능이 막히는 것.
- 사람이 보정한 값을 수집이 덮어쓰는 것.
- 근거 없이 값을 단정해 추천이 오히려 나빠지는 것. 판단이 서지 않는 값은 중립값(`MIXED`, `MODERATE`, 태그 없음)으로 둔다.
- DB 컬럼 삭제·타입 변경, 기존 API 응답 구조 변경.

## 제약

- 루트 `AGENTS.md` server 금지 규칙: Entity `@Setter`/`@Data` 금지, 외부 API 호출 예외 처리 필수, 스키마 컬럼 삭제·타입 변경 금지, 기존 API 응답 구조 유지.
- 스키마는 Flyway가 관리한다(`ddl-auto: validate`). 이 설계는 새 컬럼이 필요 없다. `familyTags`는 이미 `Set<String>`(`content_detail_family_tags`)이다.
- TourAPI 개발 계정 기준 하루 1,000건. 실시간 탐색·상세 조회와 같은 키를 쓴다.
- 스케줄은 `SchedulingConfig`(`@Profile("prod")`)가 켜진 운영에서만 돈다.
- 이슈·브랜치 규칙(`.agents/rules/branch-focus.md`, git-convention 스킬)을 따른다.

## 접근 방식 (검토한 것)

| 안 | 내용 | 결과 |
|---|---|---|
| A. 규칙 자동 추정 | 수집 때 콘텐츠 유형·신분류 코드·유모차/주차 필드로 계산 | 단독으로는 걷기 강도 등이 거칠다 |
| B. AI 1회 태깅 + 사람 검토 | AI가 태깅한 결과를 파일로 커밋, 사람이 검토 | 정확하지만 새 콘텐츠마다 다시 돌려야 한다 |
| **C. A + 사람 보정 파일** | 규칙이 기본값을 채우고, 틀린 것만 CSV로 덮어쓴다. 보정 값이 규칙보다 우선 | **채택 (사용자 결정).** 빈칸 없이 자동으로 채워지고 검수 품질을 점진적으로 올릴 수 있다 |

보정 값 저장 위치:

| 안 | 결과 |
|---|---|
| **리소스 CSV (`server/src/main/resources/content-traits/overrides.csv`)** | **채택.** PR로 검토되고 DB 컬럼·관리 API가 필요 없다. 반영은 배포 후 다음 수집 실행 때 |
| DB 테이블 + 관리 API | 제외. 권한 체계·화면이 없고 이번 범위를 넘는다 |

정기 적재 방식:

| 안 | 결과 |
|---|---|
| 매주 전체 재수집 | 제외. 콘텐츠당 상세 3회 호출이라 하루 한도를 넘을 수 있다 |
| **매일 증분 수집 + 실행당 상세 호출 상한** | **채택.** 바뀐 콘텐츠만 상세를 다시 받고, 첫 적재는 상한만큼씩 며칠에 나눠 끝난다 |

## 설계

### 1. 검수 값 계산 규칙 (A 부분)

새 컴포넌트(예: `ContentTraitRules`)가 다음 입력으로 세 값을 계산한다. 외부 호출 없이 순수 함수로 둔다.

- 입력: `contentTypeId`, 제목, `lclsSystm1`, `lclsSystm2`(목록 응답), 저장된 `ContentDetail`의 `chkBabyCarriage`·`parking`
- 계획 단계 변경: 신분류 코드표를 저장소에서 확인할 수 없어, `HARD`는 분류 코드 대신 제목 키워드(…산, 산성, 계곡, 폭포, 등산, 둘레길, 숲길)로 판정한다. 산지 사찰은 규칙으로 판정하지 않고 보정 파일에 맡긴다. `lclsSystm3`은 쓰지 않는다.
- 분류 코드로 구분되지 않는 경우(예: 도심 사찰과 산지 사찰이 같은 코드) 단정하지 않고 중립값을 쓴다 (빌더 판단).
- `indoorOutdoor`
  - 음식점(39)·문화시설(14), 또는 신분류가 전시·공연·교육 시설(VE06·VE07·VE09) → `INDOOR`
  - 자연(NA)·축제(EV, 15)·레포츠(LS, 28) → `OUTDOOR`
  - 그 밖(관광지 일반, 쇼핑, 테마공원 등) → `MIXED`
- `walkingLevel`
  - 음식점·문화시설·쇼핑 → `EASY`
  - 자연 중 산·계곡·숲길, 역사 중 산지 사찰처럼 오르막이 분명한 분류 → `HARD`
  - 나머지 → `MODERATE`
- `familyTags` (아래 태그 목록)
  - `STROLLER_OK`: `chkBabyCarriage`에 "가능"·"있음"이 들어 있고 "불가"·"없음"이 없을 때
  - `PARKING`: `parking`에 "가능"·"있음"이 들어 있고 "불가"·"없음"이 없을 때
  - `KID_FRIENDLY`: 체험(EX)·테마공원(VE02)·레포츠
  - `SENIOR_FRIENDLY`: `walkingLevel`이 `EASY`이고 `PARKING`이 붙을 때

### 2. 태그 목록

`familyTags` 값은 코드의 enum(예: `FamilyTag`)으로 정의하고 DB에는 enum 이름 문자열로 저장한다(컬럼 타입 변경 없음).

| 태그 | 뜻 | 쓰는 조건 |
|---|---|---|
| `STROLLER_OK` | 유모차 이용·대여 가능 | 아이와 함께 |
| `KID_FRIENDLY` | 아이가 즐길 거리가 있음 | 아이와 함께, 가족 전체 |
| `SENIOR_FRIENDLY` | 부모님 동반에 무리 없음 | 부모님과 함께 |
| `PARKING` | 주차 가능 | 가족 전체, 부모님과 함께 |

### 3. 보정 파일 (C 부분)

- 위치: `server/src/main/resources/content-traits/overrides.csv`, UTF-8, 머리글 포함.
- 열: `contentId,walkingLevel,indoorOutdoor,familyTags,note`
  - 값이 빈 칸이면 그 필드는 규칙 값을 쓴다(필드 단위로 덮어씀).
  - `familyTags`는 `;`로 구분한다. 태그를 모두 지우려면 `-`를 쓴다.
  - `note`는 사람용 메모이고 코드는 읽지 않는다.
- 앱 시작 시 한 번 읽어 메모리에 둔다. 잘못된 값(없는 enum 이름 등)이 있는 행은 경고 로그를 남기고 건너뛴다. 파일 전체가 깨져도 부팅은 막지 않는다.
- `dataVerifiedAt` (빌더 판단): 보정 행이 있는 콘텐츠는 값이 `null`일 때만 적용 시각을 찍고, 이후 실행에서는 유지한다. 보정 행이 파일에서 빠지면 `null`로 되돌린다. 규칙만 적용된 콘텐츠는 `null`. 즉 "사람 검수가 처음 반영된 시각"이며, 기존 보정 행의 값을 고쳐도 시각은 갱신되지 않는다.
- 이번 작업에서 파일은 머리글만 둔다.

### 4. 검수 값 적용 시점

- 콘텐츠 수집(`ContentCollectService`)은 목록에 나온 콘텐츠 중 **DB에 이미 있는 것 전부**에 대해, 상세를 다시 받았든 건너뛰었든 규칙 + 보정을 다시 계산해 저장한다. 외부 호출이 없으므로 한도와 무관하다. 그래서 규칙이나 보정 파일이 바뀌면 다음 실행에 전부 반영된다.
- 반쪽 행을 만들지 않는다 (빌더 판단): 새 콘텐츠는 지금처럼 상세를 받은 뒤에만 `TravelContent`를 만든다. 상한에 걸려 상세를 못 받은 새 콘텐츠는 저장하지 않고 다음 실행에서 받는다. 요약·주소가 빈 행이 AUGMENT 후보·주변 콘텐츠·홈 집계에 섞이지 않게 하기 위해서다.
- 축제 수집(`FestivalCollectService`)도 같은 계산을 적용한다(신분류 코드 없이 유형 15로 계산).
- DB에 있으나 `ContentDetail`이 없는 콘텐츠(상세 intro가 비어 있던 경우)는 검수 값 적용 시 빈 `ContentDetail`을 만든다.
- `ContentDetail`에는 검수 값을 한 번에 바꾸는 메서드(예: `updateTraits(...)`)를 추가한다. Setter는 쓰지 않는다.

### 5. 유모차 매핑 보완

- `TourApiDetailIntroResponse.Item`에 `chkbabycarriageculture`(14)·`chkbabycarriageleports`(28)를 추가하고 `resolvedBabyCarriage()` 후보에 넣는다.
- 기존 `TourApiDetailIntroResponseTest`에 두 타입 케이스를 추가한다.

### 6. 정기 적재

- **콘텐츠 수집**
  - 매일 실행한다(기본 cron 새벽, 설정 키로 바꿀 수 있게). 지역 3곳을 차례로 돈다.
  - 목록(`/areaBasedList2`)은 `totalCount`를 보고 모든 페이지를 읽는다. 지금은 첫 100건에서 멈춘다.
  - `TourApiListResponse.Item`에 `modifiedtime`을 추가하고, 수집 시 `TravelContent.modifiedTime`에 저장한다. 지금은 `null`을 넘겨 저장되지 않는다.
  - 증분: DB에 있는 콘텐츠의 저장된 `modifiedTime`이 목록의 `modifiedtime`과 같으면 상세 3종 호출을 건너뛴다. 기존 행은 `modifiedTime`이 `null`이라 첫 실행에서 한 번씩 다시 받는다.
  - 실행당 상세 호출 상한: 설정 키(예: `tour-api.collect.max-detail-calls`, 기본 600)로 한 실행에서 쓰는 상세 호출 수를 제한한다. 상한에 닿으면 남은 콘텐츠의 상세 호출만 건너뛰고(검수 값 적용은 계속), 다음 실행에서 이어진다. 첫 적재는 콘텐츠 양에 따라 며칠에 걸쳐 끝난다.
  - 기존 예외 처리 방식(`FeignException` 콘텐츠 단위 격리, 오류 응답 로그 후 건너뜀)을 유지한다.
- **축제 수집**
  - 매일 실행, 기준일은 실행일(Asia/Seoul) `yyyyMMdd`. 목록은 모든 페이지를 읽는다.
  - 새 축제의 `category`를 `ContentCategory.FESTIVAL`로 넣는다. 이미 null로 들어간 축제도 다음 실행에서 채워진다.
- **스케줄러**
  - `ContentSyncScheduler`에 매일 실행되는 수집 메서드를 추가한다(콘텐츠 수집 → 축제 수집). 단계별 예외 격리(`runStep`)를 그대로 쓴다.
  - 기존 주간 동기화·이미지 보강은 그대로 둔다.

### 7. 추천 점수 반영 준비

- 추천 API 코드는 아직 이 저장소에 없다. 조회 메서드는 `domain/content` 쪽에 두고, 추천 작업이 이 형태에 맞춘다 (빌더 판단).
- 조회 메서드: 콘텐츠 ID 목록을 받아 `contentId → (walkingLevel, indoorOutdoor, familyTags)`를 돌려준다(예: `ContentTraitService.findTraits(Collection<String>)`). DB에 없는 ID는 결과에 넣지 않는다. 한 번의 조회로 가져온다(`default_batch_fetch_size`로 태그 컬렉션 N+1 방지).
- ADR(`docs/adr/server/0021-...`)에 남길 내용:
  - 값의 출처(규칙 + 보정 파일, 보정 우선, `dataVerifiedAt`의 의미)
  - 추천이 쓰는 방법: 후보 ID로 위 메서드를 한 번 호출해 가점·감점에 쓴다. 값이 없으면(DB 미적재) 가감점 0, 기존 1차 규칙으로 대체(실내 여부는 `ContentCategory.isIndoor()`).
  - 조건별 반영 방향:
    - 걷기 적게: `EASY` 가점, `HARD` 감점
    - 아이와 함께: `STROLLER_OK`·`KID_FRIENDLY` 가점
    - 부모님과 함께: `SENIOR_FRIENDLY`·`PARKING` 가점, `HARD` 감점
    - 가족 전체: `KID_FRIENDLY`·`PARKING` 가점
    - 실내 대안 필요: `indoorOutdoor = INDOOR`를 실내로 본다(`MIXED`는 실내로 세지 않음)
  - 구체 가중치는 추천 구현이 정한다.

### 8. 문서

- `.agents/docs/server/tour-api-sync.md`: 자체 검수 필드 적재 방식, 정기 수집·증분·상한, 보정 파일을 반영한다.
- ADR 0021 추가, `docs/adr/README.md` 목록 갱신.

### 9. 테스트

- 규칙 계산 단위 테스트(유형·분류·유모차/주차 문구별 표 케이스, 모호한 값은 중립값).
- 보정 파일 로더: 정상 행, 빈 칸 필드는 규칙 유지, `-`로 태그 비우기, 잘못된 행 건너뜀.
- `ContentCollectService`: 전체 페이지 읽기, `modifiedTime` 저장, 변경 없는 콘텐츠는 상세 호출 안 함, 상한 도달 시 상세 호출 중단 + 검수 값은 적용, 보정 우선.
- `FestivalCollectService`: 새 축제 `category = FESTIVAL`, 검수 값 적용, 페이지 읽기.
- `ContentSyncScheduler`: 매일 수집 메서드가 지역별로 호출하고 한 단계 실패가 나머지를 막지 않음.
- 조회 메서드: 여러 ID 조회, 없는 ID 제외.

## 사용자가 정한 것

- C안(규칙 + 사람 보정 파일, 보정 우선).
- 보정 파일 초기 내용은 이번에 채우지 않는다. 운영 첫 적재 후 팀이 채운다.

## 빌더에게 맡기는 것

- 신분류 코드 중 `HARD`로 볼 분류의 정확한 목록(`/lclsSystmCode2` 코드표로 확인).
- 컴포넌트·메서드 이름, cron 기본 시각, 상한 기본값 미세 조정.
- 문구 판정("가능"·"있음"·"불가"·"없음")의 세부 처리.
- 증분 판단에 상세가 비어 있는 경우 등 경계 처리.
