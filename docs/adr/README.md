# ADR (Architecture Decision Record)

설계 결정과 그 이유를 결정 하나당 문서 하나로 남긴다. 스택별 폴더에 둔다.

| 폴더 | 스택 |
| --- | --- |
| `server/` | Spring Boot API 서버 |
| `app/` | Expo(React Native) 모바일 앱 (아직 없음, 첫 ADR을 쓸 때 만든다) |
| `client/` | Next.js 웹 클라이언트 |

## 작성 규칙

- 파일 이름은 `NNNN-영문-kebab-case.md`다. 번호는 스택 폴더마다 0001부터 이어서 매긴다.
- 결정을 뒤집을 때는 기존 문서를 지우지 않는다. 새 ADR을 쓰고, 기존 문서의 상태를 `대체됨 (NNNN)`으로 바꾼다.
- 해당 내용이 없는 절은 뺀다. `이슈`와 `결정`은 반드시 쓴다.

## 형식

```markdown
# NNNN. 결정 제목

- 상태: 제안 | 채택 | 대체됨 (NNNN) | 폐기
- 날짜: YYYY-MM-DD
- 스택: server | app | client

## 이슈

무엇을 정해야 하는가. 왜 지금 정해야 하는가.

## 결정

무엇으로 정했는가.

## 전제

결정이 기대는 사실이나 가정.

## 제약

반드시 지켜야 하는 조건.

## 고려

검토한 선택지.

## 논쟁

선택지별 장단점과 고르거나 버린 이유.
```

## 목록

### server

| 번호 | 결정 | 날짜 |
| --- | --- | --- |
| [0001](server/0001-openfeign-for-external-api.md) | 외부 API 호출에 OpenFeign 사용 | 2026-05-13 |
| [0002](server/0002-record-for-dto.md) | DTO에 record 우선 | 2026-05-13 |
| [0003](server/0003-mysql.md) | MySQL 선택 | 2026-05-13 |
| [0004](server/0004-social-login-only.md) | 소셜 로그인만 지원 | 2026-05-13 |
| [0005](server/0005-spring-mvc-sync.md) | Spring MVC(동기) 유지 | 2026-05-13 |
| [0006](server/0006-optional-itinerary-request-body.md) | 일정 생성 요청 바디는 선택 | 2026-05-16 |
| [0007](server/0007-kakao-mobility-multi-destination.md) | 근처 콘텐츠 도로 거리에 Kakao Mobility 여러 목적지 길찾기 사용 | 2026-08-30 |
| [0008](server/0008-directions-straight-line-fallback.md) | 길찾기 실패 시 직선 거리 폴백, 재시도 없음 | 2026-08-30 |
| [0009](server/0009-user-withdrawal-soft-delete.md) | 회원 탈퇴는 소프트 삭제 후 30일 뒤 Spring Batch로 하드 삭제 | 2026-09-02 |
| [0010](server/0010-augment-mode-sends-candidates.md) | AUGMENT 모드는 지역 콘텐츠 후보를 프롬프트에 실어 보냄 | 2026-09-06 |
| [0011](server/0011-day-split-and-order-nn-2opt.md) | 일차 배분·순서를 서버가 NN + 2-opt로 항상 최적화 | 2026-09-06 |
| [0012](server/0012-travel-mode-variants.md) | 이동수단별 일정안은 기존 최상위 필드 유지 + variants 래핑 | 2026-09-06 |
| [0013](server/0013-car-road-matrix-transit-approximation.md) | CAR는 Kakao 도로 행렬, TRANSIT은 도보/버스 근사 | 2026-09-06 |
| [0014](server/0014-travel-cost-approximation.md) | 교통비는 상수 기반 근사, 산출 불가는 null + 사유 코드 | 2026-09-06 |
| [0015](server/0015-opentopodata-elevation.md) | 고도 조회는 OpenTopoData srtm30m | 2026-09-06 |
| [0016](server/0016-elevation-failure-fallback.md) | 고도 조회 실패는 예외 아님(고도 미상 폴백), 재시도 없음 | 2026-09-06 |
| [0017](server/0017-rest-stops-after-ordering.md) | 휴식 스톱은 순서 확정 후 삽입, 근처 카페가 없으면 넣지 않음 | 2026-09-06 |
| [0018](server/0018-crowd-level-approximation.md) | 관광객수·혼잡도는 지역 통계 + 자체 프록시로 근사 | 2026-09-06 |
| [0019](server/0019-monthly-nationwide-visitor-fetch.md) | 방문자수는 월마다 전국 응답 1회를 페이지 순회해 세 지역을 함께 적재 | 2026-09-11 |
| [0020](server/0020-claude-sonnet-for-itinerary.md) | AI 일정 생성은 Claude Sonnet 5.5, Max 요금제 API 크레딧으로 운영 | 2026-10-17 |
| [0021](server/0021-content-traits-rules-and-overrides.md) | 검수 필드는 규칙 값 + 보정 CSV로 채우고, 추천은 조회 메서드 한 번으로 반영 | 2026-12-11 |
| [0022](server/0022-dami-haiku-tools-gateway.md) | 담이는 도구를 쓰는 Claude Haiku로, Cloudflare AI Gateway를 거쳐 호출 | 2026-12-12 |
| [0023](server/0023-dami-direct-anthropic-api.md) | 담이는 Cloudflare AI Gateway 없이 Anthropic API를 직접 호출 | 2026-12-15 |
| [0024](server/0024-dami-companion-options-existing-values.md) | 담이 동행 선택 부품은 기존 동행 값만 쓰고, 혼자·친구·연인 값은 나중에 추가 | 2026-12-18 |
| [0025](server/0025-refresh-token-rotation-grace.md) | 리프레시 토큰 교체 뒤 60초 동안 직전 토큰도 받아 현재 토큰을 돌려줌 | 2026-12-22 |
| [0026](server/0026-reason-without-placement.md) | 일정 설명에는 배치를 쓰지 않고 장소를 고른 이유만 씀 | 2026-12-22 |
| [0027](server/0027-login-session-per-device.md) | 로그인을 기기마다 따로 저장하고 회원당 5개까지 유지 | 2026-12-22 |
| [0028](server/0028-public-holidays-from-kasi.md) | 공휴일은 특일 정보 API에서 날마다 받아 저장하고, 일정 생성은 저장된 것만 읽음 | 2026-12-22 |
| [0029](server/0029-prod-mysql-container-on-ec2.md) | 운영 DB는 EC2 안의 MySQL 컨테이너로 두고, RDS는 사용자가 늘면 다시 씀 | 2026-12-23 |
| [0030](server/0030-ssm-deploy-codedeploy-when-scaling.md) | 서버 배포는 SSM Run Command를 유지하고, 서버를 두 대 이상으로 늘릴 때 CodeDeploy로 바꿈 | 2026-12-24 |
| [0031](server/0031-ai-call-limits-from-measurement.md) | AI 호출의 effort와 제한 시간을 실측으로 정하고, 일정 생성은 재시도까지 합쳐 45초로 제한 | 2026-12-24 |
| [0032](server/0032-readd-places-dropped-by-ai.md) | AI가 빠뜨린 장소는 서버가 다시 넣고, 넣지 못하면 이동수단별 `unplaced`로 이유를 알림 | 2026-12-24 |
| [0033](server/0033-dami-remembers-spoken-conditions.md) | 담이는 말한 조건을 저장하고, 고를 수 없는 동행은 앱이 들고 다니는 말로 기억 | 2026-12-26 |
| [0034](server/0034-dami-server-decides-step.md) | 담이 대화의 단계는 서버가 정하고, 휴무를 알렸는지는 지난 답의 문구로 판단 | 2026-12-26 |
| [0035](server/0035-dami-grounds-place-text-in-summary.md) | 담이의 장소 소개는 DB 소개글로만 씀 | 2026-12-27 |
| [0036](server/0036-dami-prepared-regions-and-place-intros.md) | 담이의 지원 지역은 지시문에 적고, 카드 한 줄 소개는 미리 써 둔 문장을 서버가 붙임 | 2026-12-27 |
| [0037](server/0037-dami-retries-within-request-timeout.md) | 담이는 일찍 실패한 모델 요청을 요청당 제한 시간 안에서 다시 보냄 | 2026-12-27 |
| [0038](server/0038-everyday-stores-only-when-asked.md) | 여행지로 보기 어려운 매장은 파일로 골라 두고, 사용자가 찾을 때만 추천 | 2026-12-27 |
| [0039](server/0039-stored-contents-when-tour-api-fails.md) | 관광공사 API가 막히면 저장된 장소로 목록과 상세를 보여 줌 | 2026-12-27 |
| [0040](server/0040-service-key-at-send-time.md) | 인증키는 보낼 때 붙이고, 외부 API 실패 로그는 예외 종류와 상태로 통일 | 2026-12-27 |
| [0041](server/0041-itinerary-grounds-reason-in-summary.md) | 일정의 장소 설명은 소개글에 있는 사실로만 씀 | 2026-12-29 |
| [0042](server/0042-ai-reports-without-reporter.md) | AI 답변 신고는 신고한 사람 없이 저장하고 1년 뒤 지움 | 2027-01-01 |
| [0043](server/0043-apple-login-native-only.md) | Apple 로그인은 아이폰 앱에서만 받고, 새 계정은 물어본 뒤 만듦 | 2027-01-01 |

### client

| 번호 | 결정 | 날짜 |
| --- | --- | --- |
| [0001](client/0001-content-detail-without-loading.md) | 콘텐츠 상세는 스켈레톤 없이 한 번에 응답해 없는 콘텐츠를 404로 알림 | 2026-12-23 |
| [0002](client/0002-one-map-in-app-shell.md) | 이어지는 지도 하나를 `AppShell`에 두고, 화면은 그릴 장면만 알려 줌 | 2026-12-26 |
