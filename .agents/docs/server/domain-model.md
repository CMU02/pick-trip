# 도메인 모델

이 문서는 PickTrip 서버의 핵심 Entity 관계와 주요 필드를 정의한다.
상세 필드와 제약조건은 Entity 클래스에서 확인한다.

## 관계도

```
Region 1──< TravelContent 1──1 ContentDetail
                    │
                    └──< ContentImage

User 1──< LoginSession

User 1──< Basket ──< BasketItem >── TravelContent

User 1──< Itinerary 1──< ItineraryDay 1──< ItineraryItem >── TravelContent
              │
              └──1 ShareToken
```

## 테이블 정의

### `regions`

지역 코드 테이블. 내부 코드(`HADONG`, `YEONGJU`, `YECHEON`)와 TourAPI 코드를 매핑한다.

| 필드              | 원천               | 설명                   |
| ---------------- | ------------------ | ---------------------- |
| `id`             | 자체               | 내부 지역 ID           |
| `name`           | 자체               | 하동, 영주, 예천        |
| `lDongRegnCd`    | `/ldongCode2`      | 법정동 시도 코드 (지역 필터 기준) |
| `lDongSignguCd`  | `/ldongCode2`      | 법정동 시군구 코드 (지역 필터 기준) |

> legacy `areaCode`/`sigunguCode`는 KorService2에서 신규·갱신 콘텐츠에 채워지지 않아 사용하지 않는다. (#68)

---

### `travel_contents`

TourAPI 기반 콘텐츠 원천 데이터. `content_details`와 1:1 관계.

| 필드                | TourAPI 필드                          | 설명                          |
| ------------------ | ------------------------------------- | ----------------------------- |
| `sourceContentId`  | `contentid`                           | TourAPI 콘텐츠 ID             |
| `contentTypeId`    | `contenttypeid`                       | 관광 타입 ID                  |
| `title`            | `title`                               | 장소명/콘텐츠명               |
| `regionId`         | `lDongRegnCd`, `lDongSignguCd`        | 내부 지역 참조                |
| `category`         | `contentTypeId`, `lclsSystm*`         | PickTrip 내부 카테고리        |
| `summary`          | `overview` (`/detailCommon2`)         | 한 줄 소개                    |
| `address`          | `addr1`, `addr2`                      | 주소                          |
| `latitude`         | `mapy`                                | 위도                          |
| `longitude`        | `mapx`                                | 경도                          |
| `tel`              | `tel`                                 | 문의 전화                     |
| `homepage`         | `homepage`                            | 공식 페이지                   |
| `firstImage`       | `firstimage`, `/detailImage2`         | 대표 이미지                   |
| `modifiedTime`     | `modifiedtime`                        | TourAPI 원천 수정일           |
| `dataStatus`       | `/areaBasedSyncList2`                 | `ACTIVE`, `INACTIVE`, `DELETED` |

---

### `content_details`

`travel_contents`와 1:1 관계. TourAPI `/detailIntro2`, `/detailInfo2` 기반.
자체 검수가 필요한 필드는 별도 관리 테이블 또는 관리자 입력으로 보완한다.

| 필드                   | 원천                              | 설명                        |
| --------------------- | --------------------------------- | --------------------------- |
| `useTime`             | `/detailIntro2`                   | 이용시간/운영시간            |
| `restDate`            | `/detailIntro2`                   | 휴무일                      |
| `parking`             | `/detailIntro2`                   | 주차 가능 여부              |
| `chkBabyCarriage`     | `/detailIntro2`                   | 유모차 이동 가능성 참고      |
| `chkPet`              | `/detailIntro2`                   | 반려동물 동반 가능 여부      |
| `useFee`              | `/detailIntro2`, `/detailInfo2`   | 이용요금                    |
| `reservationRequired` | 자체 검수                         | 예약 필요 여부              |
| `indoorOutdoor`       | 자체 검수 + 분류체계              | 실내/실외                   |
| `walkingLevel`        | 자체 검수                         | 걷기 부담                   |
| `familyTags`          | 자체 검수                         | 아이/부모님/가족 적합도      |
| `dataVerifiedAt`      | 자체                              | 마지막 검증일               |

---

### `content_images`

콘텐츠 이미지. TourAPI `/detailImage2` 우선, 부족 시 `관광사진 정보_GW` 보조.

| 필드                    | 원천                                         | 설명              |
| ---------------------- | -------------------------------------------- | ----------------- |
| `contentId`            | 내부                                         | 연결 콘텐츠       |
| `source`               | `TOUR_API` 또는 `PHOTO_GALLERY`              | 이미지 출처       |
| `imageUrl`             | `originimgurl`, `galWebImageUrl`             | 이미지 URL        |
| `title`                | `imgname`, `galTitle`                        | 이미지 제목       |
| `copyrightType`        | `cpyrhtDivCd`                                | 저작권 유형       |
| `photographyMonth`     | `galPhotographyMonth`                        | 촬영월 (관광사진) |

`travel_contents`의 대표 사진(`firstImage`)이 비어 있으면 응답에는 상세 사진 한 장을 대신 쓴다(`TOUR_API` 우선). 저장 행은 바꾸지 않고 읽을 때 채운다. 관광공사(`visitkorea.or.kr`) 사진 주소는 저장할 때와 응답할 때 `https`로 바꾼다(`PhotoUrls`).

---

### `login_sessions`

로그인(기기) 하나당 한 행. 회원당 최대 5개를 유지한다(ADR `docs/adr/server/0027-login-session-per-device.md`).

| 필드             | 설명                                                          |
| --------------- | ------------------------------------------------------------- |
| `id`            | 로그인 ID. 토큰의 `sid` 클레임과 같다                          |
| `userId`        | 로그인한 회원                                                 |
| `client`        | 로그인을 시작한 클라이언트 (`WEB`, `APP`). V9 이전의 로그인은 비어 있다 |
| `token`         | 현재 리프레시 토큰                                            |
| `expiresAt`     | 만료 시각. 갱신할 때마다 14일 뒤로 바뀐다                      |
| `previousToken` | 직전 리프레시 토큰. 교체 후 60초까지 받는다                    |
| `rotatedAt`     | 마지막 교체 시각                                              |

> 이전 테이블 `refresh_tokens`(회원당 한 행)는 배포를 되돌릴 때를 위해 남아 있으며 코드에서 쓰지 않는다.

---

### `baskets` / `basket_items`

사용자의 여행 바구니. 바구니와 콘텐츠는 N:M 관계이며 `basket_items`가 중간 테이블.

| 필드            | 설명                                          |
| -------------- | --------------------------------------------- |
| `userId`       | 소유자                                        |
| `region`       | 선택 지역 (`HADONG`, `YEONGJU`, `YECHEON`)    |
| `travelDate`   | 여행 시작 날짜                                |
| `duration`     | 여행 기간 (일수)                              |
| `companions`   | 동행 조건 (enum, 복수 선택 가능)              |

`basket_items` 추가 필드:

| 필드           | 설명                                              |
| ------------- | ------------------------------------------------- |
| `contentId`   | 담은 콘텐츠                                       |
| `priority`    | `MUST_VISIT`, `PREFERRED`, `OPTIONAL`             |

---

### `itineraries` / `itinerary_days` / `itinerary_items`

저장된 여행 일정. 일정 → 일차 → 항목 계층 구조.

`itineraries` 주요 필드:

| 필드              | 설명                          |
| ---------------- | ----------------------------- |
| `userId`         | 소유자                        |
| `title`          | 일정 제목                     |
| `region`         | 지역                          |
| `travelDate`     | 여행 시작 날짜                |
| `duration`       | 기간                          |
| `travelMode`     | 일정을 만들 때 가정한 이동 수단. `CAR`, `TRANSIT`. 알 수 없으면 `null` |
| `lastModifiedAt` | 마지막 수정 시각              |

`itinerary_items` 추가 필드:

| 필드            | 설명                     |
| -------------- | ------------------------ |
| `contentId`    | 배치된 콘텐츠             |
| `dayIndex`     | 몇째 날                  |
| `order`        | 해당 일차 내 순서         |
| `reason`       | AI 가 이 장소를 고른 이유 |
| `isPinned`     | 고정 여부                |

---

### `share_tokens`

일정 공유 링크 관리.

| 필드            | 설명                                          |
| -------------- | --------------------------------------------- |
| `itineraryId`  | 공유 대상 일정                                |
| `token`        | 예측 불가능한 공유 토큰 (UUID 또는 동등 수준) |
| `isActive`     | 링크 활성 여부                                |
| `createdAt`    | 생성 시각                                     |

---

### `ai_reports`

AI가 만든 글에 대한 신고. 다른 테이블과 연결하지 않고, 누가 신고했는지도 저장하지 않는다(ADR `docs/adr/server/0042-ai-reports-without-reporter.md`).

| 필드         | 설명                                                          |
| ----------- | ------------------------------------------------------------- |
| `id`        | 신고 ID                                                       |
| `target`    | 신고한 글의 종류. `DAMI_REPLY`, `ITINERARY`                    |
| `reason`    | 신고 이유. `OFFENSIVE`, `DANGEROUS`, `INACCURATE`, `OTHER`     |
| `content`   | 신고한 글. 최대 4000자                                        |
| `question`  | 바로 앞 질문. 최대 500자. 없으면 `null`                        |
| `detail`    | 덧붙인 설명. 최대 300자. 없으면 `null`                         |
| `createdAt` | 접수 시각(한국). 1년이 지나면 `AiReportPurgeScheduler`가 지운다 |
