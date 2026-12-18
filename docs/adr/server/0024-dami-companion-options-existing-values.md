# 0024. 담이 동행 선택 부품은 기존 동행 값만 쓰고, 혼자·친구·연인 값은 나중에 추가한다

- 상태: 채택
- 날짜: 2026-12-18
- 스택: server (app·client 영향)

## 이슈

담이 A2UI 작업(`docs/superpowers/specs/2026-12-18-dami-a2ui-design.md`)에 동행선택 부품이 들어간다.

Figma 시안(`담이 A2UI 시안` 페이지, `A2UI/동행선택`)의 선택지는 다섯 가지다.
- 혼자
- 친구와
- 연인과
- 아이와
- 부모님과

그런데 서비스가 아는 동행 값은 `TravelCondition`의 세 가지와 "없음"(동행 미지정)뿐이다.
- `WITH_CHILD`(아이와 함께)
- `WITH_PARENTS`(부모님과 함께)
- `WHOLE_FAMILY`(가족 전체)

"친구와", "연인과"에 해당하는 값이 없다. 부품을 만들기 전에 선택지를 정해야 한다.

## 결정

이번 담이 A2UI 작업에서는 동행선택 부품의 선택지를 **기존 값에 맞춘다**. 서버·DB·API 값은 바꾸지 않는다.

| 부품 선택지 | 값 |
| --- | --- |
| 아이와 함께 | `WITH_CHILD` |
| 부모님과 함께 | `WITH_PARENTS` |
| 가족 전체 | `WHOLE_FAMILY` |

앱 동행 화면(`app/constants/companions.ts`의 `COMPANIONS`)과 같은 세 가지다.

시안의 "혼자"도 넣지 않는다. 지금 "혼자"를 나타낼 값은 동행 미지정(`null`)뿐이다. 그래서 "혼자"를 골라도 다음 문제가 생긴다.
- 부품이 "혼자"를 고른 상태로 표시할 수 없다.
- 담이(`trip.companion`)는 아직 고르지 않은 것과 구분할 수 없다.
"혼자", "친구와", "연인과"는 나중에 값을 추가할 수 있다. "혼자"는 동행 미지정과 다른 값(예: `SOLO`)이어야 한다. 추가할 때 손댈 곳은 아래 "추가할 때 할 일"에 적어 둔다.

## 전제

- 서비스의 주 대상은 가족 여행자다(루트 `AGENTS.md` 배경). 동행 값과 추천 점수도 아이·부모님·가족 기준으로 만들어져 있다.
- 지금 동행 값은 여러 곳이 함께 쓴다.
  - 바구니 엔티티 `Basket.companions`: `@ElementCollection` + `@Enumerated(EnumType.STRING)`
  - 바구니 조건 API(`UpdateBasketConditionsRequest`)
  - 추천 점수(`RecommendationPlanner`: 아이·부모님·가족별 가중치)
  - AI 일정 생성 입력(`AiItineraryRequest`, `ItineraryService`, `ReasonSanitizer`)
  - 담이(`DamiTrip`, `DamiAction`, `DamiActionValidator`의 `COMPANIONS`, `ClaudeDamiClient` 지시문, `DamiModelReply`)
  - 앱(`CompanionType`, `COMPANION_TO_API`)
  - 웹(`client/src/types/travel-condition.ts`, `client/src/lib/tripCourses.ts`)
- 이번 작업과 동행 값 추가 작업은 독립적이다. 동행선택 부품은 앱이 아는 선택지 목록을 그리기만 하므로, 값이 늘면 목록만 늘리면 된다.

## 제약

- 기존 API 응답 구조를 깨지 않는다. 값 추가는 하위 호환이어야 한다. 구버전 앱·웹이 모르는 값을 받아도 깨지지 않아야 한다.
- DB 스키마 변경(컬럼 삭제·타입 변경)은 금지다. 값 추가가 컬럼 정의 변경을 부르는지 먼저 확인해야 한다(아래 1번).

## 고려

1. 기존 값에 맞춘다(아이와 함께·부모님과 함께·가족 전체).
2. 이번 작업에서 혼자·친구·연인 값(예: `SOLO`, `FRIENDS`, `COUPLE`)을 함께 추가한다.
3. 부품에만 "혼자", "친구와", "연인과"를 두고, 고르면 "없음"(`null`)으로 저장한다.

## 논쟁

- **1번(채택)**: 서버·DB·API 변경이 없고 담이 A2UI 작업 범위 안에서 끝난다. 시안과 선택지가 달라지는 것이 단점이다.
- **2번(보류)**: 동행 선택지를 시안 그대로 갈 수 있다. 하지만 위 "전제"의 모든 곳을 함께 고쳐야 한다. 특히 다음 두 가지 때문에 별도 작업이 맞다.
  - 추천 점수: 친구·연인에 맞는 가중치를 새로 정해야 한다.
  - 일정 생성 지시문: 친구·연인 여행에 맞는 안내를 새로 써야 한다.
- **3번(버림)**: 사용자가 고른 값이 저장되지 않아 담이와 일정 생성이 그 선택을 모른다. 고른 것이 무시되는 화면은 실패다.

## 추가할 때 할 일

"혼자", "친구와", "연인과"를 추가하는 작업은 새 이슈로 진행하고, 이 ADR을 `대체됨 (NNNN)`으로 바꾼다.

1. **DB 확인**: `Basket.companions` 컬렉션 테이블의 컬럼 타입을 운영 DB에서 확인한다. Hibernate 6은 `@Enumerated(STRING)`을 MySQL `enum(...)` 타입으로 만들 수 있다. 그렇다면 값을 추가하려면 컬럼 정의를 바꾸는 마이그레이션이 필요하다. `varchar`라면 변경할 필요가 없다.
2. **서버**
   - `TravelCondition`에 값과 한국어 라벨을 추가한다.
   - `DamiActionValidator.COMPANIONS`와 담이 지시문(`ClaudeDamiClient`)의 동행 목록을 고친다.
   - `RecommendationPlanner`에 동행별 가중치를 넣는다.
   - 일정 생성 지시문에 동행별 안내를 넣는다.
3. **앱**
   - `CompanionType`과 `COMPANION_TO_API`를 고친다.
   - 동행 선택 화면과 담이 동행선택 부품의 선택지 목록을 고친다.
   - 모르는 동행 값을 받았을 때 깨지지 않는지 확인한다.
4. **웹**: `client/src/types/travel-condition.ts`와 동행 표시 문구를 고친다.
5. **하위 호환**: 구버전 앱이 새 값을 받아도 깨지지 않는지 확인한다. 깨진다면 서버가 구버전 요청에 새 값을 내려보내지 않는 방법을 정한다.
