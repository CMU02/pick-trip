# 0021. 검수 필드는 규칙 값 + 보정 CSV로 채우고, 추천은 조회 메서드 한 번으로 반영한다

- 상태: 채택
- 날짜: 2026-12-11
- 스택: server

## 이슈

`ContentDetail`의 검수 필드(`walkingLevel`·`indoorOutdoor`·`familyTags`)는 컬럼만 있고 비어 있다. 그래서 추천이 "아이와 함께", "걷기 적게", "부모님과 함께" 같은 조건을 보장하지 못한다. 값을 어떻게 채우고, 사람이 어떻게 고치고, 수집을 어떻게 정기적으로 돌리고, 추천이 어떻게 쓸지 정해야 한다.

## 결정

### 값의 출처

- `ContentTraitRules`가 콘텐츠 유형·제목·신분류 코드·유모차/주차 문구로 기본값을 계산한다. 외부 호출 없는 순수 함수다.
- `ContentTraitOverrides`가 `server/src/main/resources/content-traits/overrides.csv`(열: `contentId,walkingLevel,indoorOutdoor,familyTags,note`)를 앱 시작 시 한 번 읽는다. 보정 값이 규칙 값보다 우선하며 필드 단위로 덮어쓴다. 빈 칸은 규칙 값을 쓰고, `familyTags`는 `;`로 구분하며 `-`는 태그를 모두 지운다. 잘못된 행은 경고 로그를 남기고 건너뛰고, 파일이 깨져도 부팅은 막지 않는다.
- `ContentTraitService.applyTraits`가 둘을 합쳐 `ContentDetail.updateTraits(...)`로 저장한다. 콘텐츠·축제 수집이 호출한다.
- `dataVerifiedAt`은 "사람 검수가 처음 반영된 시각"이다. 보정 행이 있는 콘텐츠는 값이 `null`일 때만 시각을 찍고 이후에는 유지한다. 보정 행이 파일에서 빠지면 `null`로 되돌아가고, 규칙만 적용된 콘텐츠는 `null`이다. 보정 행의 값을 고쳐도 시각은 갱신되지 않는다.
- 판단이 서지 않는 값은 중립값(`MIXED`, `MODERATE`, 태그 없음)으로 둔다.

### 규칙

- `indoorOutdoor`: 음식(39)·문화시설(14), 신분류 `VE06`·`VE07`·`VE09`는 `INDOOR`. 신분류 `NA`·`EV`·`LS`, 축제(15)·레포츠(28), `VE03`는 `OUTDOOR`. 나머지는 `MIXED`.
- `walkingLevel`: 음식(39)·문화시설(14)·쇼핑(38), 신분류 `FD`·`SH`는 `EASY`. 제목 키워드가 걸리면 `HARD`. 나머지는 `MODERATE`.
- `HARD`는 신분류 코드가 아니라 제목 키워드로 판정한다. 괄호 안 문구를 뺀 제목이 `산`으로 끝나거나 `산성`·`계곡`·`폭포`·`등산`·`둘레길`·`숲길`·`자락길`을 포함하거나 "토지길 1코스"처럼 길 이름 뒤에 코스 번호가 붙으면 `HARD`다. 신분류 코드표(`/lclsSystmCode2`)를 저장소에서 확인하지 못해 택한 shortcut이며(코드에 `shortcut:` 주석으로 남김), 코드표를 확인하면 분류 코드 기준으로 바꾼다.
- 산지 사찰은 도심 사찰과 분류 코드가 같아 규칙으로 단정하지 않고 `MODERATE`로 둔다. 보정 파일에서 `HARD`로 고친다.
- `familyTags`: `STROLLER_OK`(유모차 문구에 "가능"·"있음"이 있고 "불가"·"없음"·"불능"이 없음), `PARKING`(주차 문구가 같은 조건), `KID_FRIENDLY`(신분류 `EX`·`LS`·`VE02` 또는 레포츠 28이면서 `HARD`가 아님), `SENIOR_FRIENDLY`(`EASY`이면서 `PARKING`). 보정에 `familyTags`가 있으면 그 값이 태그 전체를 대체하며 `SENIOR_FRIENDLY`도 자동으로 붙지 않는다.
- 문화시설(14)·레포츠(28)의 유모차 필드(`chkbabycarriageculture`·`chkbabycarriageleports`)를 `resolvedBabyCarriage()` 후보에 넣었다. 실시간 상세 조회(`TourApiContentMapper`)도 같은 메서드를 쓰므로 14·28 타입의 유모차 값을 이제 함께 돌려준다.

### 정기 수집

- 콘텐츠·축제 수집을 매일 새벽 3시(Asia/Seoul)에 돌린다(`ContentSyncScheduler.collectDaily`, `tour-api.collect.cron`). 기존 주간 동기화·이미지 보강은 그대로 둔다.
- 목록은 `totalCount`를 보고 모든 페이지를 읽는다(타입별 최대 20페이지 안전 상한). 목록의 `modifiedtime`을 `TravelContent.modifiedTime`에 저장하고, 저장값과 같으면 상세 3종 호출을 건너뛴다.
- 실행당 상세 호출 상한은 `tour-api.collect.max-detail-calls`(기본 600)이며 단위는 논리 API 호출 수다. 콘텐츠 1건이 3콜(common·intro·image)이므로 한 실행에 약 200건을 받는다. `DetailCallBudget` 하나를 세 지역이 공유한다. 실패한 호출도 차감하고, 상한에 닿으면 남은 콘텐츠의 상세 호출만 건너뛰며 다음 실행에서 이어진다.
- Feign 재시도(`Retryer`, 최대 3회) 때문에 논리 호출 1회가 HTTP 요청 여러 번이 될 수 있다. 그래서 상세 호출에서 재시도 대상 실패(`RetryableException`: 5xx·타임아웃)가 한 번이라도 나면 `DetailCallBudget.exhaust()`로 그 실행의 남은 상세 호출을 모두 멈춘다. 4xx 같은 일반 실패는 그 콘텐츠만 건너뛴다. 목록 호출의 재시도 실패는 그 타입의 목록만 멈춘다.
- 목록·축제 호출은 상한 밖이다. 한 실행에 목록 약 21~35콜(3지역 × 7타입 × 페이지 수), 축제 3~6콜이 더 든다.
- 상세 응답이 HTTP 200 + 오류 결과코드면 그 콘텐츠를 저장하지 않는다. 수정 시각이 찍히지 않아 다음 실행에 다시 받고, 기존 콘텐츠에는 검수 값만 적용한다. 공통 정보가 오류이거나 새 콘텐츠의 공통 정보가 비어 있으면 소개·이미지 호출도 하지 않는다.
- DB 조회·저장 실패(제약 위반 등)는 콘텐츠·축제 1건 단위로 잡아 로그를 남기고 건너뛴다. 한 건 때문에 지역의 남은 수집이 매일 같은 자리에서 멈추지 않게 하기 위해서다. 축제는 1건마다 짧은 트랜잭션으로 저장한다.
- 첫 적재는 며칠에 나눠 끝난다. 기존 행은 `modifiedTime`이 `null`이라 첫 실행에서 한 번씩 다시 받는다.
- 검수 값 적용은 외부 호출이 없어 상한과 무관하다. 목록에 나온 DB 보유 콘텐츠 전부에 매 실행 규칙 + 보정을 다시 계산하므로, 규칙이나 CSV가 바뀌면 다음 실행에 전부 반영된다.
- 상한에 걸려 상세를 못 받은 새 콘텐츠는 저장하지 않고 다음 실행에서 받는다. 요약·주소가 빈 반쪽 행이 후보에 섞이지 않게 하기 위해서다.
- 축제 수집은 기준일을 실행일로 하고 새 축제의 `category`를 신분류 코드로 정하고, 코드가 없으면 `FESTIVAL`로 넣는다. 이전에 `null`로 들어간 축제도 다음 실행에서 채워진다. 축제도 지역당 최대 20페이지 안전 상한을 두며, 상한에 닿으면 경고 로그를 남긴다(콘텐츠 목록도 같다).
- 축제 검수 값은 `/searchFestival2` 항목의 `lclsSystm1/2`로 계산한다. 콘텐츠 수집이 계산한 값을 축제 수집이 분류 코드 없이 다시 덮어쓰지 않게 하기 위해서다. 신분류 코드가 없는 항목은 기존 콘텐츠의 카테고리를 바꾸지 않고, 검수 값이 이미 있으면 다시 계산하지 않는다.
- 보정 파일은 머리글만 둔 채 배포한다. 운영에서 첫 적재가 끝난 뒤 팀이 대표 장소부터 PR로 채운다. 반영은 배포 후 다음 수집 실행 때다.

### 추천이 쓰는 방법

- 후보 콘텐츠 ID 목록으로 `ContentTraitService.findTraits(Collection<String>)`를 한 번 호출한다. `contentId → (walkingLevel, indoorOutdoor, familyTags)` 맵을 돌려준다. DB에 없는 ID와, 상세는 있지만 검수 값이 한 번도 적용되지 않은(`walkingLevel`·`indoorOutdoor`가 모두 `null`) ID는 키가 없다. 빈 입력은 조회 없이 빈 맵을 돌려준다.
- 키가 없으면(미적재·미적용) 가감점 0으로 두고 기존 1차 규칙으로 대체한다. 실내 여부는 `ContentCategory.isIndoor()`를 쓴다.
- 조건별 반영 방향은 다음과 같다. 구체 가중치는 추천 구현이 정한다.

| 조건 | 반영 방향 |
| --- | --- |
| 걷기 적게 | `EASY` 가점, `HARD` 감점 |
| 아이와 함께 | `STROLLER_OK`·`KID_FRIENDLY` 가점, `HARD` 감점 |
| 부모님과 함께 | `SENIOR_FRIENDLY`·`PARKING` 가점, `HARD` 감점 |
| 가족 전체 | `KID_FRIENDLY`·`PARKING` 가점, `HARD` 감점 |
| 실내 대안 필요 | `indoorOutdoor = INDOOR`를 실내로 본다. `MIXED`는 실내로 세지 않는다 |

## 전제

- TourAPI 개발 계정은 하루 1,000건이고, 실시간 탐색·상세 조회와 같은 키를 쓴다. 수집이 한도를 다 쓰지 않도록 실행당 600콜로 제한한다.
- 스케줄은 `SchedulingConfig`가 켜진 prod 프로파일에서만 돈다.
- 추천 API는 별도 작업에서 만들고 있다. 이 작업은 `findTraits`와 이 문서까지만 제공하며 아직 추천이 `findTraits`를 쓰지 않는다.
- `chkbabycarriageculture`·`chkbabycarriageleports` 필드명은 실제 TourAPI 응답으로 확인하지 못했다. 단위 테스트로 매핑만 검증했으므로 첫 적재 뒤 값이 채워지는지 확인한다.
- `/areaBasedList2` 응답의 `modifiedtime`과 `/searchFestival2` 응답의 `lclsSystm1/2`가 온다고 가정했지만 실제 응답으로 확인하지 못했다. `modifiedtime`이 없으면 증분 건너뛰기가 동작하지 않아 매 실행 상한까지 상세를 다시 받는다. 운영 첫 실행의 "남은 상세 호출" 로그로 확인한다.

## 제약

- Entity에 `@Setter`·`@Data`를 쓰지 않는다. 값 변경은 `updateTraits` 같은 메서드로 한다.
- DB 컬럼 삭제·타입 변경과 기존 API 응답 구조 변경은 하지 않는다. `familyTags`는 기존 `content_detail_family_tags`에 enum 이름 문자열로 저장한다.
- 외부 호출은 `FeignException`을, 저장은 `RuntimeException`을 콘텐츠 단위로 잡아 격리하고, 실패하면 기존 데이터를 유지하며 로그를 남긴다.
- 실시간 조회 흐름(`TourApiContentAdapter`)은 바꾸지 않는다.

## 고려

값 채우기

- A. 규칙 자동 추정
- B. AI 1회 태깅 + 사람 검토
- C. 규칙 + 보정 CSV

보정 값 저장 위치

- 리소스 CSV
- DB 테이블 + 관리 API

정기 적재

- 매주 전체 재수집
- 매일 증분 수집 + 실행당 호출 상한

## 논쟁

- A 규칙 단독: 빈칸 없이 채워지지만 걷기 강도 등이 거칠다.
- B AI 태깅: 정확하지만 새 콘텐츠마다 다시 돌려야 한다.
- C(채택): 규칙이 빈칸 없이 자동으로 채우고, 틀린 것만 CSV로 고쳐 검수 품질을 점진적으로 올린다.
- 리소스 CSV(채택): PR로 검토되고 DB 컬럼·관리 API가 필요 없다. 반영이 배포 후 다음 수집 때라는 지연은 감수한다.
- DB 테이블 + 관리 API: 권한 체계·화면이 없어 범위를 넘는다.
- 매주 전체 재수집: 콘텐츠당 상세 3회 호출이라 하루 한도를 넘을 수 있다.
- 매일 증분 + 상한(채택): 바뀐 콘텐츠만 상세를 다시 받고, 첫 적재는 상한만큼씩 며칠에 나눠 끝난다.
- 제목 키워드 HARD: 코드표 없이 쓸 수 있지만 제목에 의존해 오탐·누락이 있다. 틀린 건 보정 CSV로 고친다.
