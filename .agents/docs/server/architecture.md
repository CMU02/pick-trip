# 패키지 구조와 도메인 책임

## 패키지 구조

```text
src/main/java/travel_agency/pick_trip
├── PickTripApplication.java
├── gloal        # 공통 계층. 패키지 이름이 global이 아니라 gloal이다
│   ├── aop
│   ├── config
│   ├── error
│   ├── filter
│   ├── jwt
│   ├── mcp
│   ├── scheduler
│   └── security
├── infra
│   └── ai
└── domain
    ├── auth
    ├── basket
    ├── content
    ├── favorite
    ├── home
    ├── itinerary
    ├── region
    ├── share
    └── user
```

## 도메인 책임

| 도메인         | 책임                                       |
|-------------|------------------------------------------|
| `auth`      | Kakao / Google OAuth, 토큰 발급·검증           |
| `user`      | 내부 사용자 계정 관리                             |
| `region`    | 지역 코드 및 메타데이터 (HADONG, YEONGJU, YECHEON) |
| `content`   | 지역 콘텐츠 저장·검색·필터                          |
| `basket`    | 여행 바구니 및 우선순위 관리                         |
| `favorite`  | 콘텐츠 즐겨찾기 추가·삭제·조회                       |
| `home`      | 홈 화면 집계 (통계, Hero 이미지, 지역 카드)             |
| `itinerary` | AI 일정 생성 연동, 저장, 수정                      |
| `share`     | 공유 토큰 생성 및 공개 일정 조회                      |
