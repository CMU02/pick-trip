# API 엔드포인트 초안

이 문서는 PickTrip 서버가 클라이언트에 제공하는 내부 REST API 목록을 정의한다.
실제 요청/응답 스키마는 구현 후 OpenAPI(Swagger)로 확정한다.

## 공통 규칙

- 기본 접두사: `/api/v1`
- 인증이 필요한 API: `Authorization: Bearer <accessToken>` 헤더 필요
- 비로그인 허용 API: 인증 헤더 없이 호출 가능

## Auth

| 메서드  | URL                             | 인증 필요 | 설명                          |
| ------ | ------------------------------- | :------: | ----------------------------- |
| GET    | `/oauth2/authorization/kakao`   | X        | 카카오 로그인 시작             |
| GET    | `/oauth2/authorization/google`  | X        | 구글 로그인 시작               |
| GET    | `/login/oauth2/code/{provider}` | X        | 소셜 로그인 콜백 (Spring 처리)  |
| POST   | `/api/v1/auth/oauth/exchange`   | X        | 일회용 코드를 토큰으로 교환     |
| POST   | `/api/v1/auth/apple`            | X        | 아이폰 앱의 Apple 로그인        |
| POST   | `/api/v1/auth/token/refresh`    | X        | 액세스 토큰 재발급, 리프레시 토큰 교체 |
| DELETE | `/api/v1/auth/logout`           | O        | 로그아웃 (요청한 기기의 로그인만 끝냄) |

현재 로그인 사용자 정보 조회는 `GET /api/v1/users/me` 로 제공한다(사용자 섹션 참고).

### 토큰 재발급

- `POST /api/v1/auth/token/refresh` 는 리프레시 토큰도 함께 교체한다. 클라이언트는 응답의 `refreshToken` 으로 반드시 바꿔 저장한다.
- 교체 후 60초 동안은 직전 토큰도 받는다. 이때는 다시 교체하지 않고 현재 리프레시 토큰을 그대로 돌려주며 액세스 토큰만 새로 만든다. 응답을 받지 못한 브라우저가 로그아웃되지 않게 하기 위해서다(ADR `docs/adr/server/0025-refresh-token-rotation-grace.md`).
- 그 밖의 토큰은 401 `AUTH_REFRESH_TOKEN_NOT_FOUND`, 만료되면 401 `AUTH_EXPIRED_TOKEN`, 서명이나 형식이 잘못되면 401 `AUTH_INVALID_TOKEN`, 탈퇴한 회원이면 403 `AUTH_FORBIDDEN` 이다.
- 리프레시 토큰은 로그인(기기)마다 하나이고 교체와 유예도 따로 동작한다. 다른 기기에서 로그인해도 기존 로그인은 유지된다.

### 로그인 유지와 로그아웃

- 회원당 최대 5개의 로그인을 유지한다. 새로 로그인할 때 만료된 것을 지우고, 5개를 넘으면 가장 오래 쓰지 않은 것부터 끝낸다(ADR `docs/adr/server/0027-login-session-per-device.md`).
- 액세스·리프레시 토큰의 `sid` 클레임이 어느 로그인인지 가리킨다. 클라이언트는 이 값을 쓰지 않는다.
- `DELETE /api/v1/auth/logout` 은 액세스 토큰의 로그인만 끝낸다. 토큰이 없으면 401 `AUTH_REQUIRED`, 만료됐으면 401 `AUTH_EXPIRED_TOKEN` 이고 로그인은 서버에 남으므로, 클라이언트는 토큰을 갱신한 뒤 다시 호출한다.
- 회원 탈퇴는 모든 기기의 로그인을 끝낸다. 어느 경우든 이미 발급된 액세스 토큰은 만료(최대 1시간)까지 유효하다.

### 소셜 로그인 흐름

카카오·구글 모두 Spring Security 의 `oauth2Login` 이 처리한다. 클라이언트는 인가 코드를 다루지 않는다.

1. 클라이언트가 `/oauth2/authorization/{kakao|google}?nonce=<난수>` 로 이동. 앱은 `client=app` 을 함께 보낸다
2. 공급자 로그인·동의 후 `/login/oauth2/code/{provider}` 로 콜백
3. 서버가 사용자를 저장한 뒤 일회용 코드를 `?code=...` 로 붙여 리다이렉트. 웹은 `app.oauth2.redirect-uri`,
   앱은 `app.oauth2.app-redirect-uri` 로 보낸다. 토큰은 URL 에 싣지 않는다
4. 클라이언트가 60초 안에 `POST /api/v1/auth/oauth/exchange` 로 `code` 와 1번의 `nonce` 를 보내면,
   서버가 이때 로그인을 저장하고 `accessToken`, `refreshToken` 을 돌려준다

발급하지 않은 코드이거나 만료·재사용됐거나 `nonce` 가 다르면 401 `AUTH_INVALID_EXCHANGE_CODE`, 교환 전에 탈퇴한 회원이면
403 `AUTH_FORBIDDEN` 이다.

### Apple 로그인 (아이폰 앱)

Apple 은 iOS 가 띄우는 로그인 창을 쓰므로 `oauth2Login` 을 거치지 않는다(ADR `docs/adr/server/0043-apple-login-native-only.md`).

1. 앱이 `nonce` 를 만들고 그 SHA-256 소문자 hex 를 Apple 에 넘겨 식별 토큰을 받는다
2. `POST /api/v1/auth/apple` 로 `identityToken`, `nonce`(원문), `fullName`, `createAccount` 를 보낸다
3. 회원이면 `accessToken`, `refreshToken` 을 돌려준다. 회원이 아니고 `createAccount` 가 `false` 이면 아무것도 저장하지 않고
   404 `AUTH_APPLE_ACCOUNT_NOT_FOUND` 이다. 앱은 새 계정이 생긴다고 알린 뒤 같은 토큰으로 `createAccount: true` 를 다시 보낸다

토큰은 발급 뒤 10분까지 받는다. 토큰이 잘못됐거나 Apple 공개키를 받지 못하면 401 `AUTH_PROVIDER_ERROR` 이다.

새 공급자를 추가하려면 `application.yaml` 에 registration·provider 를 넣고
`OAuth2UserInfoFactory` 에 분기를 추가한다.

## 사용자

| 메서드 | URL                | 인증 필요 | 설명                                                                  |
| ----- | ------------------ | :------: | --------------------------------------------------------------------- |
| GET   | `/api/v1/users/me` | O        | 현재 로그인 사용자 정보 조회                                            |
| DELETE | `/api/v1/users/me` | O       | 회원 탈퇴 (모든 기기의 로그인을 끝내고 소프트 삭제, 30일 후 일괄 하드 삭제. 유예 기간 내 재로그인 시 복구). 탈퇴한 동안에는 그 회원의 공유 링크도 닫힌다 |
| POST  | `/api/v1/users/me/apple/revoke` | O | 탈퇴 전에 Apple 로그인 연결 끊기 (`authorizationCode`). 성공하면 204, 끊지 못하면 502 `AUTH_APPLE_REVOKE_FAILED` 이고 앱은 탈퇴를 이어 간다 |

## 콘텐츠

| 메서드 | URL                      | 인증 필요 | 설명                                      |
| ----- | ------------------------ | :------: | ----------------------------------------- |
| GET   | `/api/v1/contents`            | X        | 콘텐츠 목록 조회 (지역, 카테고리, 필터 등) |
| GET   | `/api/v1/contents/{id}`       | X        | 콘텐츠 상세 조회                           |
| GET   | `/api/v1/contents/{id}/nearby` | X       | 해당 콘텐츠 좌표 기준 반경 내 주변 콘텐츠 조회 (거리순) |
| POST  | `/api/v1/contents/summaries`  | X        | 콘텐츠 카드 DB 일괄 조회 (바구니·담이 카드, TourAPI 미호출) |

목록·상세는 TourAPI를 실시간으로 부르고, 실패하면 DB에 수집한 장소로 같은 구조의 응답을 만든다. 조건에 맞는 장소만 없으면 빈 목록을 주고, 그 지역의 장소나 상세를 찾을 장소가 DB에 없으면 `CONTENT_PROVIDER_FAILED`(502)를 낸다(ADR 0039).

목록·상세 응답의 각 콘텐츠에는 관광객수 지표 `visitorStats` 가 붙는다 (없으면 `null`).

- `totalVisitors` — 기간 누적 방문자수. 자체 프록시일 때는 그 콘텐츠가 바구니에 담긴 횟수.
- `dailyAverageVisitors` — 일평균 방문자수. 자체 프록시일 때는 `null`.
- `period` — 집계 기간 (예: `"2026-05~2026-06"`). 자체 프록시일 때는 `null`.
- `source` — `"한국관광공사 지역별 방문자수"`(공공데이터포털 15101972) 또는 `"PickTrip 내부 지표"`.
- `baseDate` — 기준일 (`yyyy-MM-dd`).
- `approximate` — **항상 `true`**. 개별 장소 단위 관광객수를 주는 공개 데이터가 없어, 지역(시군구) 단위 통계를 그 지역 콘텐츠 값으로 그대로 내려주거나 자체 프록시로 대체하기 때문이다.

폴백 순서는 `지역 통계 → 자체 프록시(바구니에 담긴 횟수) → null` 이다. 지표 조회가 실패해도 콘텐츠 응답 자체는 정상 반환하며 `visitorStats` 만 `null` 이 된다.

상세 응답에는 축제 여는 기간 `eventStartDate`, `eventEndDate`(`yyyy-MM-dd`)도 붙는다. 수집한 DB 행의 값을 읽으며, 축제가 아니거나 날짜를 모르거나 조회가 실패하면 `null` 이다. 목록에는 없다.

목록·일괄 조회 카드에는 `defaultStayMinutes`(정수, 분)도 붙는다. 일정 생성이 그 장소에 쓰는 기본 체류 시간으로, 콘텐츠 유형별 값이다(관광지 120, 문화시설 90, 축제 150, 레포츠 150, 쇼핑 60, 음식점 60, 그 밖 90). 앱은 바구니 체류 시간 스테퍼를 이 값에서 시작한다. 나중에 붙인 필드라 없거나 `null`일 수 있다.

`POST /api/v1/contents/summaries` 는 요청 `{ "contentIds": ["..."] }`(1~30개, 빈 값·null 원소 불가, 아니면 400)를 받아 `{ "items": [<콘텐츠 카드>] }` 를 돌려준다. 요청 순서를 지키고 중복 id는 한 번만 돌려주며, DB에 없거나 좌표·카테고리·유형 ID가 없어 카드를 못 만드는 id는 건너뛴다. `dataStatus` 는 거르지 않는다.

`GET /api/v1/contents/{id}/nearby` 는 쿼리 파라미터 `radiusKm`(기본 5, 최대 20)과 `size`(기본 10, 최대 30)를 받는다.

응답 각 항목의 거리·시간 필드:

- `distanceKm` — 거리(km). `distanceBasis` 로 산출 기준을 구분한다.
- `distanceBasis` — `ROAD`(Kakao Mobility 길찾기로 계산한 실제 자동차 도로 거리) 또는 `STRAIGHT`(직선 거리, 길찾기 실패 시 폴백).
- `durationMinutes` — 자동차 소요 시간(분). `distanceBasis` 가 `STRAIGHT` 이면 `null`.

정렬은 항상 `distanceKm` 오름차순이다. 직선 거리로 상위 `size` 개 후보를 추린 뒤 그 후보만 도로 거리를 조회한다(사용량 절약). 길찾기 API 장애 시 직선 거리 정렬로 폴백하며, 목적지별로 경로를 찾지 못한 항목만 `STRAIGHT` 로 표시된다(부분 폴백).

조회 소스는 응답의 `source` 필드로 구분한다.

- `LOCAL` — 로컬 적재분(`travel_contents`)에서 Haversine 근사로 조회. 기준 콘텐츠가 로컬에 있고 좌표가 유효하며 반경 내 로컬 행이 1건 이상일 때.
- `TOURAPI` — 로컬로 답할 수 없어(기준 콘텐츠 미적재 · 좌표 없음/(0,0) · 반경 내 로컬 행 0건) TourAPI `locationBasedList2`로 조회. 좌표는 로컬 또는 TourAPI 상세에서 확보하며, 기준 콘텐츠 자신·MVP 외 콘텐츠 타입은 제외한다. 이 소스에서는 `summary`가 항상 `null`이고, 대상 지역(하동·영주·예천) 밖 항목은 `region`이 `null`이다.

두 소스를 섞지 않는다. TourAPI가 기준 콘텐츠를 모르면 `CONTENT_NOT_FOUND`, 로컬·TourAPI 어디에서도 좌표를 얻지 못하면 `CONTENT_LOCATION_UNKNOWN`, TourAPI 호출이 실패하면 `CONTENT_PROVIDER_FAILED` 를 반환한다.

## 여행 바구니

| 메서드  | URL                               | 인증 필요 | 설명                     |
| ------ | --------------------------------- | :------: | ------------------------ |
| GET    | `/api/v1/baskets`                 | O        | 여행 바구니 조회          |
| POST   | `/api/v1/baskets/items`           | O        | 바구니에 콘텐츠 추가      |
| PATCH  | `/api/v1/baskets/items/{itemId}`  | O        | 바구니 항목 부분 갱신 (우선순위·희망 체류시간) |
| DELETE | `/api/v1/baskets/items/{itemId}`  | O        | 바구니에서 콘텐츠 제거    |

`POST /api/v1/baskets/items`·`BasketItemResponse` 는 선택 필드로 `desiredStayMinutes`(10~480 사이 분 단위)를 받는다. 사용자가 그 장소에 머무르고 싶은 시간을 직접 지정하며, 지정하지 않으면 콘텐츠 타입별 기본 체류시간을 따른다.

`PATCH /api/v1/baskets/items/{itemId}` 는 `priority`·`desiredStayMinutes` 를 모두 선택 필드로 받는 부분 갱신이다. 값을 보낸 필드만 바뀌고 나머지는 유지되며, 최소 하나는 보내야 한다(둘 다 없으면 400).

## 일정

| 메서드 | URL                                       | 인증 필요 | 설명                     |
| ----- | ----------------------------------------- | :------: | ------------------------ |
| POST  | `/api/v1/itineraries/generate`            | O        | AI 일정 생성 요청         |
| POST  | `/api/v1/itineraries`                     | O        | 일정 저장                 |
| GET   | `/api/v1/itineraries`                     | O        | 저장된 일정 목록 조회 (요약, 최근 수정순) |
| GET   | `/api/v1/itineraries/{id}`                | O        | 저장된 일정 상세 조회     |
| PATCH | `/api/v1/itineraries/{id}`                | O        | 일정 수정 (순서, 추가 등) |
| POST  | `/api/v1/itineraries/{id}/regenerate`     | O        | 전체 또는 하루 일정 재생성|
| DELETE| `/api/v1/itineraries/{id}`                | O        | 저장된 일정 삭제          |

`POST /api/v1/itineraries/generate` 는 선택 요청 바디를 받는다. 바디를 보내지 않으면 기존과 동일하게 동작한다.

```json
{
  "mode": "STRICT",
  "startContentId": "773075",
  "travelModes": ["CAR", "TRANSIT"],
  "dayStartTimes": ["09:30", "10:00"]
}
```

| 필드   | 타입   | 기본값     | 설명                                                          |
| ------ | ------ | ---------- | ------------------------------------------------------------- |
| `mode` | enum   | `STRICT`   | `STRICT` = 바구니에 담은 장소만으로 구성. `AUGMENT` = AI 가 같은 지역의 적재 콘텐츠를 추가 제안할 수 있음 |
| `travelModes` | enum 배열 | `["CAR"]` | 만들 일정안의 이동수단. `CAR`(자동차) · `TRANSIT`(대중교통). 모드마다 일정안이 하나씩 나오며, 중복은 제거하고 최대 4개까지만 만든다. 미지정·빈 배열이면 기존과 같은 자동차 단일안이다 |
| `startContentId` | string | 없음 | 여행을 시작할 바구니 항목의 `contentId`. 일차 배분과 하루 순서 최적화는 이 값과 무관하게 항상 수행하며(AI 배분은 초기값), 이 값은 앵커 고정 여부만 결정한다. 지정하면 그 장소에서 동선을 시작해 해당 일차의 첫 스톱으로 고정하고, 미지정이면 첫 스톱도 최적화 대상이 된다. 바구니에 없는 값이면 `ITINERARY_INPUT_INSUFFICIENT` |
| `dayStartTimes` | `"HH:mm"` 문자열 배열 | 없음(전부 09:00) | 일차별 하루 시작 시각. 인덱스가 일차 순서(1일차 = `[0]`)이고, 원소가 `null`이거나 일차 수보다 배열이 짧으면 그 일차는 기본값(09:00)으로 시작한다. 배열이 일차 수보다 길면 남는 원소는 무시한다. 05:00~18:00 범위를 벗어나거나 형식이 올바르지 않으면 `VALIDATION_FAILED` |

`AUGMENT` 에서는 같은 지역의 유효 콘텐츠 후보를 AI 프롬프트에 함께 실어 보내고, 응답으로 돌아온 장소 중 DB 에 없거나 다른 지역인 것은 서버가 제거한다. 추가된 장소는 응답 항목의 `addedByAi` 가 `true` 이며, 사용자가 저장 전에 제거할 수 있다.

응답에는 이동수단별 일정안이 `variants` 배열로 담긴다.

```jsonc
{
  "title": "...",        // = variants[0].title
  "region": "HADONG",
  "travelDate": "2026-10-01",
  "duration": 2,
  "days": [],            // = variants[0].days
  "adjustments": [],     // = variants[0].adjustments
  "suggestions": [],     // 최상위 유지
  "variants": [
    {
      "label": "자동차 힐링 루트", "travelMode": "CAR", "title": "...", "days": [], "adjustments": [],
      "metrics": {
        "totalTravelMinutes": 50,
        "totalWalkingMinutes": 0,
        "totalTransitCost": 3158,
        "placeCount": 3,
        "unavailableReasons": {}
      },
      "unplaced": []
    }
  ]
}
```

**하위호환 규칙**: 최상위 `title`·`days`·`adjustments` 는 `variants[0]` 의 값을 그대로 복제한 것이다.
`variants` 를 모르는 기존 클라이언트는 지금까지처럼 최상위 필드만 읽으면 되고, 이동수단을 지정하지 않으면
`variants` 는 자동차 안 하나뿐이라 기존 응답과 내용이 같다.

각 `variants` 항목의 필드는 `label`(사용자 노출용 일정안 이름), `travelMode`, `title`, `days`, `adjustments`,
`metrics`(안끼리 비교하는 지표), `unplaced`(고른 장소지만 이 안에 넣지 못한 장소) 다.

### `variants[].unplaced` — 넣지 못한 장소

AI 가 바구니의 장소를 빠뜨리면 서버가 다시 넣고, 넣을 수 없는 장소만 여기에 담는다. 여행 기간 내내 휴무인 장소는 AI 가 넣었어도 일정에서 빼고 여기에 담는다. 이동 시간이 달라 안마다 다를 수 있다.
없으면 빈 배열이며 `null` 은 내리지 않는다. "꼭 가기" 장소와 `startContentId` 는 언제나 일정에 넣으므로 여기에 나오지 않는다.
다만 고른 장소가 모두 내내 휴무면 모두 일정에 남긴다. 빼면 고른 장소가 하나도 남지 않거나 채울 수 없는 빈 일차가 생길 때도 필요한 만큼 남긴다. 남긴 장소는 여기에 담지 않고 `notes` 에 휴무 안내를 붙인다.

```json
"unplaced": [
  { "contentId": "128503", "title": "의신마을", "reasonCode": "CLOSED", "message": "여행 기간 동안 모두 휴무예요." }
]
```

화면에는 `message` 를 그대로 보여 준다. `reasonCode` 는 늘어날 수 있다. 서버는 여는 날의 모든 자리에 넣어 보고, 가장 많은 조건을 통과한 자리를 기준으로 이유 하나만 내린다.

| 코드 | 의미 | `message` |
|------|------|------|
| `CLOSED` | 여행 기간 내내 휴무다 (`travelDate` 가 있을 때만 판단) | 여행 기간 동안 모두 휴무예요. |
| `OUT_OF_HOURS` | 어느 자리에 넣어도 그 장소의 관람이 폐장 시각을 넘긴다 | 운영시간(09:00~17:00) 안에 들를 수 있는 시간이 없어요. (운영시간을 다 알지 못하면 괄호를 뺀다) |
| `CONFLICT` | 운영시간 안에 들를 자리는 있지만, 모두 다른 장소의 관람이 폐장 시각을 넘기거나 더 늦어진다 | 넣으면 다른 장소가 운영시간을 넘겨요. |
| `NO_TIME` | 운영시간에는 문제가 없는 자리가 있지만, 하루가 21:00 을 넘겨 끝나거나 이미 넘긴 날이 더 늦어진다 | 넣으면 하루 일정이 밤 9시를 넘어요. |

`AUGMENT` 에서 빠진 장소가 있으면 고른 장소를 먼저 넣고, 남은 자리에 AI 추가 제안을 넣는다. 자리가 없거나 내내 휴무라 뺀 추가 제안은 `unplaced` 에 담지 않는다. 빈 일차를 채울 고른 장소가 없으면 내내 휴무인 추가 제안도 휴무 안내와 함께 일정에 남을 수 있다.

### `variants[].metrics` — 일정안 비교 지표

스플릿 뷰에서 안을 나란히 놓고 비교하기 위한 값이다. 별도 비교 엔드포인트는 없고 생성 응답에 그대로 포함한다.

| 필드 | 타입 | 설명 |
|------|------|------|
| `totalTravelMinutes` | number\|null | 전 일차 이동 시간(분) 합. 일차별 `days[].totalTravelMinutes` 의 합과 같다 |
| `totalWalkingMinutes` | number\|null | 도보로 분류된 구간의 시간(분) 합. `CAR` 은 주차 후 도보를 모델에 두지 않아 항상 0 이다 |
| `totalTransitCost` | number\|null | 총 예상 교통비(원). 상수 기반 개략 추정이다 |
| `placeCount` | number\|null | 전 일차 방문 장소 수 |
| `unavailableReasons` | object | 산출하지 못한 지표의 사유 코드(`지표명` → 코드). 전부 산출되면 `{}` |

**모든 안이 같은 키 집합을 반환한다.** 산출할 수 없는 지표도 키를 빼지 않고 값을 `null` 로 내리며,
그 이유를 `unavailableReasons` 에 담는다. 스플릿 뷰가 열을 맞춰 그릴 수 있게 하기 위함이다.

```jsonc
"metrics": {
  "totalTravelMinutes": 40,
  "totalWalkingMinutes": 0,
  "totalTransitCost": null,
  "placeCount": 3,
  "unavailableReasons": { "totalTransitCost": "UNKNOWN_TRAVEL_DISTANCE" }
}
```

사유 코드는 다음과 같다.

| 코드 | 의미 |
|------|------|
| `UNKNOWN_TRAVEL_DISTANCE` | 구간 좌표(또는 도로 거리)가 하나도 없어 이동 거리를 잴 근거가 없다 |

"해당 없음"은 산출 불가가 아니다. 예를 들어 `CAR` 의 `totalWalkingMinutes` 는 언제나 `0` 이며 사유 코드를 남기지 않는다.
방문 장소가 0~1곳이라 이동 구간 자체가 없으면 교통비는 `null` 이 아니라 `0` 원이다.

### 교통비 계산 정책

교통비는 실시간 요금 조회가 아니라 상수 기반 개략 추정이다. 단가는 `application.yaml` 의 `itinerary.cost` 설정값이며,
유가·요금이 개정되면 코드가 아니라 설정만 바꾼다.

| 설정 | 기본값 | 근거 |
|------|--------|------|
| `itinerary.cost.car-cost-per-km-won` | 142 | 휘발유 1,700원/L ÷ 연비 12km/L ≒ 142원/km |
| `itinerary.cost.transit-base-fare-won` | 1500 | 경남·경북 시내버스 성인 현금 기본요금(2025년 기준) |

- `CAR` — `총 이동 km × car-cost-per-km-won`. 총 이동 km 는 일차별 `totalTravelKm` 의 합이다.
  **통행료는 0 으로 근사한다.** 하동·영주·예천은 고속도로보다 국도 비중이 높아 유료 구간을 지나는 경우가 드물다.
  주차비도 장소별 요금 데이터가 없어 포함하지 않는다.
- `TRANSIT` — `transit-base-fare-won × 승차 횟수`. 승차 횟수는 실제 이동 거리(직선거리 × 우회 계수 1.3)가
  `WALK_MAX_KM`(2.0km)을 넘는 구간 수다. 그 이하 구간은 도보로 보고 요금을 매기지 않으며, 도보 판정 경계는
  이동시간 환산과 같은 상수를 쓴다.
  **국내에 지역 시내버스 요금 공개 API 가 없어 환승 할인·거리 비례(시계외) 요금을 반영하지 못한다.**
  대중교통 길찾기 API(ODsay 등)를 붙이면 실측 요금으로 교체한다.
- 좌표가 없어 구간 거리를 하나도 재지 못하면 교통비는 `null` + `UNKNOWN_TRAVEL_DISTANCE` 다.
  일부 구간만 거리를 모르면 잰 구간만으로 근사한다(과소 추정).

이동시간 모델은 이동수단마다 다르다.

- `CAR` — Kakao Mobility 여러 목적지 길찾기로 얻은 실제 도로 거리·소요 시간을 쓴다. 길찾기가 실패하거나
  기준점 반경 10km 를 벗어나 응답에서 빠진 구간은 직선거리 × 우회 계수(1.3) ÷ 평균 속도로 폴백한다.
  이때 평균 속도는 실측에 성공한 구간에서 관측한 값을 쓰고, 성공한 구간이 하나도 없으면 35km/h 를 쓴다.
- `TRANSIT` — 실제 이동 거리 2.0km(`WALK_MAX_KM`) 이하는 도보 3.5km/h, 그보다 먼 구간은 대기 15분 +
  시내버스 25km/h 로 환산한다. 노선·배차를 모르는 근사이며 대중교통 길찾기 API 연동 시 실측으로 교체한다.

일정안이 여러 개여도 AI 는 한 번만 호출한다. 같은 AI 결과·같은 장소 집합으로 스케줄링만 이동수단별로 다시 돌린다.

### 도보 경사 반영과 휴식 스톱 자동 삽입

도보로 분류되는 구간(= `TRANSIT` 이면서 실제 이동 거리가 `WALK_MAX_KM` 이하)에는 오르막 추가 시간이 붙는다.
장소 좌표의 해발고도를 조회해(고도 소스는 `.agents/docs/server/elevation-source.md`) 구간 누적 상승고도를 구하고,
Naismith 규칙 근사(상승 600m 당 +60분)로 이동시간에 더한다. 자동차 구간에는 붙지 않으며, 고도를 모르는 구간은
상승고도 0·페널티 0 이라 고도 조회 이전과 결과가 같다. 고도 조회는 일정안 수와 무관하게 요청당 한 번만 한다.

각 항목(`items[]`)에는 **이전 스톱 → 이 스톱** 구간의 값이 따로 실린다. 프론트가 "오르막 반영 +N분" 캡션을 붙이는 용도다.

- `elevationGainMeters` — 구간 상승고도(m). 하루 첫 스톱·자동차 구간·고도 미상은 `0`.
- `inclinePenaltyMinutes` — 오르막으로 추가된 이동시간(분). 일차 `totalTravelMinutes` 에 이미 포함돼 있으므로 더하지 않는다.
- 저장·수정 요청(`POST /api/v1/itineraries`, `PATCH /api/v1/itineraries/{itineraryId}`)의 항목에 같은 이름으로 실어 보내면 저장되고, 저장된 일정 조회 응답에도
  같은 필드로 내려온다. 생략하거나 값이 없던 기존 일정은 `0` 이다.

마지막 휴식 이후 **누적 도보 시간이 90분** 이상이거나 **누적 상승고도가 200m** 이상이면, 그 스톱 뒤에 근처 카페를
휴식 스톱으로 자동 삽입하고 누적값을 리셋한다(한 일차에 여러 번 삽입될 수 있다). 삽입 대상은 `TRANSIT` 안뿐이다.

- 삽입된 항목은 응답 항목의 **`addedForRest` 가 `true`** 이며, `reason` 에 삽입 이유(도보 시간 초과 / 상승고도 초과 /
  둘 다)가 한국어로 담긴다. AI 추가 제안(`addedByAi`)과는 구분되며 두 값이 동시에 `true` 가 되지 않는다.
- 실제 콘텐츠(`contentId`·`title`·방문 시각을 모두 가진 근처 음식 분류 콘텐츠)라 저장·수정 요청에 그대로 실어 보낼 수
  있고, 사용자가 저장 전에 지울 수도 있다.
- 체류 시간은 30분이며, 뒤따르는 스톱의 방문 시각은 그만큼 밀린다.
- 이미 그 일정에 있는 장소는 후보에서 제외한다. 근처에 카페가 없거나 조회가 실패하면 예외 없이 삽입만 건너뛴다.

`POST /api/v1/itineraries/generate` 응답 최상위에는 혼잡 기반 순서변경 제안 `suggestions` 배열이 있다 (제안이 없으면 빈 배열). 제안은 첫 번째 안(`variants[0]`)의 확정 시각을 기준으로 만들며 최상위에만 둔다.

- `type` — 제안 종류. 현재는 `CONGESTION_REORDER` 뿐이다.
- `message` — 사용자에게 보여줄 한국어 문장.
- `dayIndex` — 제안이 적용되는 일차.
- `contentId` — 붐비는 장소.
- `swapWithContentId` — 대신 먼저 방문할 장소 (없으면 `null`).

확정된 방문 시작 시각이 속한 시간대에 그 장소의 혼잡이 `HIGH` 이고, 같은 일차 뒤쪽에 같은 시간대 혼잡이 더 낮은 장소가 있을 때만 제안한다. **서버는 제안대로 재정렬하지 않는다.** 사용자가 수락하면 클라이언트가 순서를 바꾼 일정으로 `PATCH /api/v1/itineraries/{id}` 를 호출해 반영한다. 혼잡 조회가 실패해도 일정 생성은 정상 진행되며 `suggestions` 는 빈 배열이 된다.

### 저장된 일정의 이동 수단 `travelMode`

저장한 일정이 어떤 이동 수단으로 만든 안인지 나타낸다. 값은 `CAR`(자동차) · `TRANSIT`(대중교통)이고, 저장할 안의 `variants[].travelMode` 를 그대로 보낸다.

| API | 뜻 |
| --- | --- |
| `POST /api/v1/itineraries` | 선택 필드. 생략하거나 `null` 이면 `null` 로 저장한다 |
| `PATCH /api/v1/itineraries/{id}` | 선택 필드. 보내면 바꾸고, 생략하거나 `null` 이면 저장된 값을 유지한다(이 필드를 모르는 예전 앱이 값을 지우지 않게 한다). 값을 `null` 로 되돌릴 수는 없다 |
| `POST /api/v1/itineraries/{id}/regenerate` | 새로 만든 첫 안(`variants[0]`)의 값으로 바꾼다. 재생성은 이동 수단을 입력받지 않아 지금은 언제나 `CAR` 다 |

저장·수정·재생성·상세 조회·공유 조회 응답은 언제나 `travelMode` 를 담는다. `null` 은 알 수 없다는 뜻이며, 이 필드가 생기기 전에 저장했거나 값을 보내지 않은 일정이 그렇다. 클라이언트는 `null` 을 자동차로 단정하지 않는다.

목록 조회는 요약 정보(`itineraryId`, `title`, `region`, `travelDate`, `duration`, `lastModifiedAt`)만 반환하며 일차·항목은 포함하지 않는다. 상세는 `GET /api/v1/itineraries/{id}` 를 사용한다. 일정 삭제 시 해당 일정의 활성 공유 토큰도 함께 비활성화된다.

## 추천

| 메서드 | URL                       | 인증 필요 | 설명                                        |
| ----- | ------------------------- | :------: | ------------------------------------------- |
| POST  | `/api/v1/recommendations` | X        | 지역·여행 조건에 맞는 콘텐츠 추천 (비로그인 허용) |

요청 필드:

| 필드 | 타입 | 필수 | 설명 |
| ---- | ---- | :--: | ---- |
| `region` | enum | O | `HADONG` 등 지역 enum 이름. 알 수 없는 값이면 400 |
| `duration` | number | O | 여행 일수 (1~31) |
| `travelDate` | `yyyy-MM-dd` | X | 받기만 하고 추천에는 쓰지 않는다 |
| `conditions` | `TravelCondition` 배열 | X | 동행·스타일 조건 |
| `excludeContentIds` | string 배열 | X | 결과에서 뺄 `contentId`. 최대 200개, null 원소 불가 |
| `size` | number | X | 추천 개수. 1~50, 미지정이면 일수 기반 기본값 (1일 5 · 2일 8 · 3일 12 · 그 이상 일수×4) |
| `category` | `ContentCategory` | X | 지정하면 그 카테고리만 추천 |

응답: `{ "items": [{ "content": <콘텐츠 카드>, "priority": "MUST_VISIT", "reason": "..." }] }`

규칙 요약: 후보는 DB의 해당 지역 활성(`ACTIVE`) 콘텐츠 중 좌표·카테고리·유형 ID가 있는 것이다. 검수된 콘텐츠 특성(동행·걷기·실내외)으로 조건 점수를 매겨 높은 순으로 고르며, 축제는 제외한다. 후보가 없으면 `items` 는 빈 배열이다.

## 담이

| 메서드 | URL | 인증 필요 | 설명 |
| ----- | --- | :------: | ---- |
| POST  | `/api/v1/dami/messages` | X | 담이 대화 한 턴 (비로그인 허용). 로그인하면 `Authorization`으로 사용자 단위 제한을 쓴다 |

헤더: `X-Device-Id` — 비로그인이면 필수(최대 64자), 없으면 400 `DAMI_DEVICE_ID_REQUIRED`.

요청 필드:

| 필드 | 타입 | 필수 | 설명 |
| ---- | ---- | :--: | ---- |
| `message` | string | O | 사용자 말. 최대 500자 |
| `history` | 배열 | O | 이전 턴 `{ user, dami, places[] }`. `dami`에는 받은 `text`를 그대로 넣는다("단계와 칩" 참고). 최대 20턴, 턴당 말 1000자, `places` 최대 12개. 모델에는 최근 턴부터 8000자까지만 싣는다 |
| `trip` | object | O | 현재 여행 상태 `{ region, tripDate{startDate,nights}, companion, styles, travelModes, departTime, basket[], companionNote }`. `styles` 최대 5개·`travelModes` 최대 2개(null 원소 불가), `basket`은 최대 30개 `{ contentId, title, priority(최대 20자), stayMinutes }`. `companionNote`(선택)는 고를 말에 없는 동행("친구들과")이다. 앱은 20자까지 보내고 서버는 40까지 받는다. `companion`이 있으면 무시한다 |
| `mapView` | object | X | 지금 지도에 보이는 범위 `{ south, west, north, east }`. 있으면 "이 근처"를 이 범위 안에서 찾는다. 값이 없거나 위도 ±90·경도 ±180을 벗어나거나 `south < north`, `west < east`가 아니면 400이 아니라 보내지 않은 것으로 본다 |
| `today` | `yyyy-MM-dd` | O | 클라이언트 기준 오늘. 서버가 자기 날짜로 다시 맞춘다 |

응답: `{ text, mood, places, actions, suggestions, missing, readyToPlan, a2ui, conditions, companionNote, step }`

- `mood` — `neutral` `happy` `thinking` `surprised` `sad` `cheer`. 모델의 말을 서버 문장으로 갈아 끼운 답은 `sad`다.
- `places` — `{ content: <콘텐츠 카드>, reason }`. `step`이 `DATE`·`PLAN`이면 빈 배열이고, `CLOSED`면 여행 내내 쉬는 곳을 뺀다. 바꾸지 못한 답에서는 담지 못한 장소도 뺀다.
- `suggestions` — 다음 말 제안, 최대 3개. 단계에 따라 서버가 정하는 칩은 아래 "단계와 칩"을 따른다.
- `missing` — 아직 없는 것 `REGION` `TRIP_DATE` `PLACES`
- `conditions` — 이번 답을 고를 때 쓴 조건. `MAP_AREA` `REGION` `TRIP_DATE` `COMPANION` `TRAVEL_MODES` `STYLES` 가운데 해당하는 것이 이 순서로 오며, 없으면 빈 배열이다.
  - 장소를 고르지 않은 답이면 빈 배열이다(`DATE`·`PLAN`도 그렇다). `MAP_AREA`는 `places`가 모두 `mapView` 범위 안에서 찾은 장소일 때 온다. `REGION`은 그렇지 않고 `places`가 모두 정해진 지역의 장소일 때 온다. 둘은 함께 오지 않는다.
  - 나머지는 모델이 고르고, `actions`를 적용한 뒤 값이 있는 것만 남긴다. `COMPANION`은 `companion`이나 `companionNote`가 있으면 된다.
- `companionNote` — 이번 메시지로 알게 된, 고를 말에 없는 동행(20자 이내 한 줄). 없으면 `null`이다. `actions`를 적용한 뒤 `companion`이 있으면 `null`이다. 앱은 이 값을 기억했다가 다음 요청의 `trip.companionNote`로 보낸다. `SET_COMPANION`이 오면 기억한 값을 지우고, 같은 응답의 `companionNote`가 있으면 그것으로 바꾼다.
- `a2ui` — 여행 부품. `step`에 맞지 않는 부품은 서버가 뺀다. `CompanionPicker`는 어느 단계에도 오지 않는다. `actions`를 적용한 뒤 날짜가 있으면 `DatePicker`를 빼되, 날짜를 바꾸려는 답에는 남긴다.
  - 박 수만 말하고 출발일을 모르면 달력의 `dataModel`에 `/trip/startDate`는 `null`, `/trip/nights`만 값이 있다(0~30). 이때 `SET_TRIP_DATE` action은 오지 않는다.
- `step` — 지금 단계. `REGION` `PLACES` `DATE` `CLOSED` `PLAN` 중 하나다. 부품을 그리지 않는 앱에도 온다. 아래 "단계와 칩"을 본다.
- `actions` — 서버가 검증한 것만 오며, 앱은 배열 순서대로 적용한다. `type`은 10종이며 아래 순서가 적용 순서다.
  - `SET_REGION`(`region`), `SET_TRIP_DATE`(`startDate`, `nights`), `SET_COMPANION`(`companion`), `SET_STYLES`(`styles`), `SET_TRAVEL_MODES`(`travelModes`), `SET_DEPART_TIME`(`departTime`), `ADD_PLACES`(`contentIds`), `REMOVE_PLACE`(`contentIds`), `SET_PRIORITY`(`contentIds`, `priority`), `SET_STAY_MINUTES`(`contentIds`, `stayMinutes`)
  - 바꿔 달라는 말뿐 아니라 사용자가 자기 여행의 사실로 말한 조건도 action으로 온다("가족이랑 갈 만한 곳 있어?" → `SET_COMPANION`). 장소는 담아 달라고 말할 때, 장소를 정할 때, 쉬는 곳을 바꿀 때 담는다.
  - 모든 action에는 `reason`(바꾼 이유, 60자 이내 한 줄)이 있다. 없거나 60자를 넘거나 줄바꿈이 있으면 `null`이다. 여러 action을 하나로 묶으면 남은 것 가운데 처음으로 비지 않은 이유를 쓴다. 장소 지역을 따라 서버가 만든 `SET_REGION`은 `null`이다.
  - 날짜·동행·스타일·이동수단·출발 시각을 지금과 같은 값으로 다시 정하는 action은 내지 않는다. 다만 `SET_REGION`이나 `SET_TRIP_DATE`가 함께 오면 앱이 출발 시각을 비우므로 같은 값의 `SET_DEPART_TIME`도 낸다.
  - `ADD_PLACES`는 한 지역 장소만 담는다. 바구니가 비어 있고 지역이 다르면 장소 지역으로 `SET_REGION`을 함께 낸다. 바구니가 차 있으면 바구니에 실제로 담긴 장소의 지역(섞였거나 못 찾으면 `trip.region`)과 다른 장소는 버린다. 지금 지역과 같은 `SET_REGION`은 내지 않는다.
  - `ADD_PLACES`는 활성이고 콘텐츠 카드로 만들 수 있는 장소만, 바구니 30곳을 넘지 않게 요청 순서대로 담는다. 같은 응답의 `SET_REGION`으로 바구니가 비면 30곳이 다 비고, 아니면 같은 응답의 `REMOVE_PLACE` 수만큼 자리가 난다.
  - `SET_COMPANION`의 `companion`이 `null`이면 동행 해제다. `trip.companionNote`가 있으면 `companion`이 이미 비어 있어도 그 말을 지우라는 뜻으로 온다. 모델이 목록 밖 값을 내면 action을 버린다.
  - `SET_DEPART_TIME`의 `departTime`은 `"HH:mm"` 문자열이며 05:00~18:00(포함)만 허용하고, 1일차 시작 시각이다. 해석할 수 없거나 범위 밖이면 그 action만 버린다. `SET_TRIP_DATE`가 같은 응답에 있으면 일차별 시작 시각을 비운 뒤 적용된다.
  - `SET_PRIORITY`는 `contentIds`와 `priority`(`MUST_VISIT` `PREFERRED` `OPTIONAL`), `SET_STAY_MINUTES`는 `contentIds`와 `stayMinutes`(10~480)를 쓴다. `contentIds`가 비었거나 요청 `trip.basket`에 없는 id가 하나라도 있으면 action 전체를 버린다. 같은 응답에서 `REMOVE_PLACE`로 빠지는 id는 뺀다. `SET_REGION`이 남으면 항목 편집은 모두 버린다. 같은 id가 여러 번 오면 마지막 값을 쓰며, 값마다 action 하나로 묶는다.
- `places[].reason`은 그 장소의 한 줄 소개다. 서버가 미리 써 둔 문장(40자 이내)을 붙이고, 아직 없는 장소는 소개글 앞부분(60자까지)을 쓴다. 둘 다 없으면 `""`다. `suggestions`는 공백을 지우고 중복을 뺀다.
- `trip.region`이 지원하지 않는 값이거나 비어 있으면 `missing`에 `REGION`이 들어간다.

### 단계와 칩

서버가 요청의 `trip`에 이번 `actions`를 적용한 상태로 단계를 하나 정한다(ADR 0034).

| `step` | 뜻 | 남는 부품 |
| ---- | ---- | ---- |
| `REGION` | 지역이 없다 | `PlaceCard` |
| `PLACES` | 장소를 고르는 중 | `PlaceCard`, `PlaceCompare`, `AskDami` |
| `DATE` | 날짜를 묻거나 바꾼다 | `DatePicker` |
| `CLOSED` | 여행 내내 갈 수 없는 바구니 장소가 있다 | `PlaceCard` |
| `PLAN` | 일정을 만들지 묻는다 | `PlanPreview`, `PrimaryButton` |

단계는 위에서부터 처음 맞는 것이다.

1. 지역이 없으면 `REGION`
2. 날짜를 바꾸려는 답이면 `DATE`
3. 갈 수 없는 곳이 있고 그대로 두기로 하지 않았으면 `CLOSED`
4. 바구니가 두 곳보다 적으면 `PLACES`
5. 바구니에 없는 장소를 추천했으면 `PLACES` (정하는 말이나 그대로 두기로 한 답은 건너뛴다)
6. 날짜가 있으면 `PLAN`
7. 정하는 말이거나 모델이 달력을 골랐으면 `DATE`, 아니면 `PLACES`

바꾸지 못한 답은 `DATE`·`PLAN`이 되지 않는다. 그 자리면 쉬는 곳이 남아 있을 때 `CLOSED`, 아니면 `PLACES`다.

앱이 보내는 정해진 말(끝의 마침표는 무시한다):

| `message` | 효과 |
| ---- | ---- |
| `담은 곳으로 정할게`, `이걸로 정할게` | 장소를 정한 것으로 본다. 바구니가 두 곳 이상이고 날짜가 없으면 `DATE` |
| `날짜를 바꿀래` | 날짜가 있고 새 날짜가 없으면 `DATE`. 날짜가 있어도 달력이 온다 |
| `그대로 둘래` | 아래 "휴무" 참고 |

- `DATE`인데 모델이 달력을 빠뜨리면 서버가 `DatePicker`를 넣는다.
- `PlanPreview`·`PrimaryButton`은 일정을 만들 준비가 됐을 때만 남는다.
- `AskDami`는 `PLACES`에서 아직 장소를 정할 수 없고 장소 부품이 없는 답에만 남는다. 남으면 `suggestions`는 빈 배열이다. 바꾸지 못한 답에는 오지 않는다.
- "장소를 정할 수 있다"는 바구니와 이번 추천을 합쳐 두 곳 이상이라는 뜻이다. 추천이 여러 지역이면 세지 않는다. 바구니가 있는데 추천의 지역이 여행 지역과 달라도 세지 않는다.

| `step` | `suggestions` |
| ---- | ---- |
| `PLACES` (장소를 정할 수 있다) | `이걸로 정할게`, `다른 곳도 볼래`, 모델 제안 하나 |
| `PLACES`, 정할 수 없지만 추천 장소가 있다 | `다른 곳도 볼래`, 모델 제안 (최대 2개) |
| `CLOSED`, 바구니에 없는 추천 장소가 없다 | `비슷한 곳으로 바꿔 줘`, `날짜를 바꿀래`, `그대로 둘래` |
| `CLOSED`, 바구니에 없는 추천 장소가 있다 | `날짜를 바꿀래`, `그대로 둘래` |
| 그 밖 | 모델 제안 (최대 3개) |

- `PLACES`에서 정해진 칩과 뜻이 같은 모델 제안은 뺀다.
- 바꾸지 못한 답은 모델 제안을 쓰지 않는다. 그래서 칩이 비면 `다른 곳도 볼래`를 넣는다.

### 서버가 채우는 날짜와 지역

사용자가 말했는데 모델이 틀리게 낸 값은 서버가 채운다. 앱에는 보통의 `actions`로 온다. 애매하면 채우지 않는다.

- `SET_TRIP_DATE`: 모델이 낸 action의 시작일이 비었거나 지난 날짜면, 또는 박 수가 없거나 0~30 밖이면 채운다.
  - 시작일은 이번 메시지에서 말한 날짜를 쓴다. 모델의 답도 같은 날짜를 말해야 한다.
  - 박 수는 이번 말 → 모델 값 → 지금 여행 → 이력 순서로 찾는다. 없으면 채우지 않는다.
  - 모델이 이 action을 내지 않았거나 달력(`DatePicker`)을 골랐으면 채우지 않는다.
- `SET_REGION`: 모델이 낸 값을 모르면 메시지의 지역 이름으로 채운다. 그 값이 `안동`처럼 다른 지역 이름이면 채우지 않는다.
- 모델이 `SET_REGION`을 내지 않아도, 추천이 모두 한 지역이고 메시지에 그 이름이 있으면 채운다. `trip`에 지역과 바구니가 비어 있을 때만이다.

### 휴무

서버는 대화를 저장하지 않는다. 휴무를 알렸는지, 그대로 두기로 했는지는 `history[].dami`의 글자로만 안다. 그래서 앱은 받은 `text`를 서버가 덧붙인 문장까지 그대로 넣는다. 빼면 같은 안내가 또 나오고 "그대로 둘래"가 적용되지 않는다.

`history[].dami`는 1000자까지다. `text`가 넘으면 앱은 이렇게 잘라야 한다.

- `쉬는 곳은 그대로 둘게요.`로 시작하면 앞을 남긴다. 이 문장이 그대로 두기의 표시다.
- 아니면 앞을 잘라 끝을 남긴다. 휴무 안내는 끝에 붙는다.

서버는 휴무를 이렇게 다룬다.

- `CLOSED`에서 아직 알리지 않은 곳이 있으면 서버의 안내 문장이 들어간다.
  - 날짜·지역·바구니가 이번에 바뀌었으면 `text`를 안내 문장으로 바꾼다.
  - 아니면 모델 말 뒤에 붙인다. 이때 모델 말의 질문 문장은 뺀다. 남는 말이 없으면 안내 문장만 온다.
- 이번 답의 변경으로 새로 쉬게 된 곳은 전에 알렸거나 그대로 두기로 했어도 다시 알린다. 달력으로 고른 날짜는 앱이 `trip`에 넣어 보내므로 여기에 해당하지 않는다.
- 날짜가 있을 때, 일부만 쉬는 곳과 확인 필요한 곳을 서버가 질문 앞에 알린다. 말로 날짜를 정하거나 바꾼 답에는 바구니 전체, 장소를 담거나 바꾼 답에는 새로 담은 곳이 대상이다. `step`이 `CLOSED`이거나 바꾸지 못한 답에는 넣지 않는다. 넣을 때 모델의 질문은 마지막 하나만 남긴다.
  - 예: `소수서원은 1월 12일(화)에 쉬어요. 무섬마을은 가기 전에 쉬는 날을 확인해 보세요.`
  - 모델이 이미 같은 말을 했으면 되풀이하지 않는다.
- 그대로 두기는 그 휴무를 이미 알린 상태에서만 적용된다. 아니면 `CLOSED`에 머문다.
  - `그대로 둘래`를 보내거나, 모델이 `PlanPreview`를 고르고 날짜·바구니를 바꾸는 action이 없을 때다.
  - 이미 알린 뒤 모델의 말이 `쉬는 곳은 그대로 둘게요.`로 시작해도 적용된다. 날짜·바구니를 바꾸는 action이 있거나, 바꿀지 다시 묻는 답이거나, `비슷한 곳으로 바꿔 줘`에 대한 답이면 적용하지 않는다.
  - 적용한 뒤 담이가 쉰다고 덧붙이기만 한 답은 정한 것을 풀지 않는다. 다만 그곳이 쉰다고 다시 알리며 `바꿀까요`·`옮길까요`로 물은 답은 새 알림으로 보아 다시 정해야 한다.
  - 적용되면 `text`는 `쉬는 곳은 그대로 둘게요.`로 시작한다. 바구니가 두 곳보다 적으면 `PLAN`이 아니라 `PLACES`다.
- 바꿀 곳을 담지 못하면 기존 장소도 빼지 않는다. `text`는 `그곳은 지금 담을 수 없어요. 다른 곳을 찾아볼까요?`다.
- 담이의 장소 찾기 도구 `findPlaces`는 여행 내내 쉬는 곳을 뺀다. 추천 API(`POST /api/v1/recommendations`)의 결과는 바뀌지 않는다.

제한: 하루 기준 비로그인 기기당 20회, 비로그인 전체 1000회(기기 ID를 바꿔 가며 보내는 경우 대비), 로그인 사용자당 60회, 전체 2000회. 막힌 호출은 횟수에 세지 않는다. 메모리로 세므로 서버 재시작 시 초기화되고 인스턴스 간에 공유되지 않는다.

오류 코드: `DAMI_DEVICE_ID_REQUIRED`(400), `DAMI_RATE_LIMITED`(429), `DAMI_TIMEOUT`(504, Haiku 요청 하나가 20초를 넘었거나 한 턴이 45초를 넘긴 뒤 도구를 또 부름), `DAMI_PROVIDER_FAILED`(502, 연결 실패·응답 해석 실패·한 턴 도구 호출 한도 초과). 요청 검증 실패는 400.

### AI 답변 신고

| 메서드 | URL | 인증 필요 | 설명 |
| ----- | --- | :------: | ---- |
| POST  | `/api/v1/dami/reports` | X | AI가 만든 글을 신고한다 (비로그인 허용) |

헤더: `X-Device-Id`(선택) — 하루 한도를 셀 때만 쓰고 저장하지 않는다. 없거나 비었거나 64자를 넘으면 400이 아니라, 그런 신고를 모두 한 사람으로 묶어 센다. 로그인해도 기기 기준으로 센다.

요청 필드:

| 필드 | 타입 | 필수 | 설명 |
| ---- | ---- | :--: | ---- |
| `target` | enum | O | `DAMI_REPLY`(담이의 답), `ITINERARY`(일정의 AI 설명) |
| `reason` | enum | O | `OFFENSIVE`, `DANGEROUS`, `INACCURATE`, `OTHER` |
| `content` | string | O | 신고할 글. 공백만은 안 되고 최대 4000자 |
| `question` | string | X | 바로 앞 질문. 최대 500자. 비었거나 공백뿐이면 `null`로 저장한다 |
| `detail` | string | X | 덧붙인 설명. 최대 300자. 비었거나 공백뿐이면 `null`로 저장한다 |

응답: 204, 본문 없음.

오류 코드: `VALIDATION_FAILED`(400), `AI_REPORT_RATE_LIMITED`(429, 기기별 하루 20건 또는 전체 하루 2000건 초과. 한국 시각 자정에 초기화). 저장한 신고만 세고, 담이 대화 한도와는 따로 센다.

신고한 사람은 저장하지 않으며 접수 1년 뒤 지운다(ADR `docs/adr/server/0042-ai-reports-without-reporter.md`).

## 일정 공유

| 메서드 | URL                              | 인증 필요 | 설명                         |
| ----- | -------------------------------- | :------: | ---------------------------- |
| POST  | `/api/v1/itineraries/{id}/share` | O        | 공유 링크(토큰) 생성          |
| GET   | `/api/v1/share/{token}`          | X        | 공유 토큰으로 일정 조회       |

일정 주인이 탈퇴했거나 회원 정보가 없으면 없는 토큰과 같은 404 `SHARE_ITINERARY_NOT_FOUND` 로 답하고, 유예 기간 안에 계정을 복구하면 같은 토큰으로 다시 조회된다.

조회 응답의 `travelMode` 는 [저장된 일정의 이동 수단](#저장된-일정의-이동-수단-travelmode)과 같은 뜻이며, 알 수 없으면 `null` 이다.
