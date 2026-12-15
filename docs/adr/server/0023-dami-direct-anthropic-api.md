# 0023. 담이는 Cloudflare AI Gateway 없이 Anthropic API를 직접 호출

- 상태: 채택
- 날짜: 2026-12-15
- 스택: server

## 이슈

ADR 0022는 담이 호출이 Cloudflare AI Gateway를 거치도록 정했다. Spring AI 2.1 업그레이드(#251)에서 Anthropic SDK가 API 키를 `x-api-key` 대신 `Authorization: Bearer`로 보내도록 바뀌었다. 게이트웨이의 Anthropic 엔드포인트는 이 헤더를 제공자 키로 알아보지 못해, 검증에서 담이 호출이 402로 실패했다. 게이트웨이를 계속 거칠지 정해야 한다.

## 결정

- 담이는 Anthropic API(`https://api.anthropic.com`)를 직접 호출한다. 일정 생성(ADR 0020)과 같은 Console API 키를 쓰고, Max 20x에 포함된 월 200달러 Console 크레딧으로 운영한다.
- 코드는 바꾸지 않는다. 운영 `.env`에서 `DAMI_BASE_URL`과 `DAMI_GATEWAY_TOKEN`을 빼면 `pick-trip.dami.base-url` 기본값으로 직접 호출하고, 게이트웨이 토큰이 비어 있으면 `cf-aig-authorization` 헤더도 붙이지 않는다.
- 게이트웨이를 다시 쓸 수 있게 설정 키와 헤더 처리는 남겨 둔다.
- 이 ADR은 ADR 0022의 게이트웨이 경유만 바꾼다. 모델(Haiku), 도구, 서버 검증, 하루 제한, 재시도·시간 상한 등 나머지 결정은 ADR 0022를 따른다.

## 전제

- 게이트웨이에서 실제로 쓰던 기능은 요청 로그 수집뿐이다. 속도 제한·캐시·저장된 제공자 키(BYOK)는 꺼져 있었다.
- 게이트웨이는 우리 키를 알아보면 그 키로 Anthropic에 넘기므로 과금은 Anthropic 계정에서 나간다. 키를 알아보지 못하면 Unified Billing(Cloudflare 크레딧)으로 결제를 시도한다. #251 검증에서 `x-api-key` 요청은 `wholesale: false`로 200, `Authorization: Bearer` 요청은 `rejection_reason: payment_defaulted`로 402가 게이트웨이 로그에 남았다.
- Anthropic API는 `Authorization: Bearer`와 `x-api-key`를 모두 받는다. #251 검증에서 직접 호출은 `Authorization: Bearer`로 200을 받았다.

## 제약

- ADR 0022의 "IP 제한은 Cloudflare에서 건다"는 Cloudflare 도메인 앞단 규칙이다. AI Gateway와 무관하므로 그대로 유지한다.
- 게이트웨이를 다시 쓰면 API 키를 `x-api-key` 헤더로 보내야 한다. `Authorization: Bearer`는 게이트웨이가 제공자 키로 인식하지 않는다.
- 게이트웨이에 Unified Billing이 켜져 있으면 키 헤더 문제가 생겼을 때 실패하는 대신 Cloudflare 크레딧으로 과금될 수 있다. 다시 쓴다면 Unified Billing을 끄고 쓴다.

## 고려

- 게이트웨이를 유지하고 속도 제한을 실제로 설정한다.
- 게이트웨이를 빼고 Anthropic API를 직접 호출한다.

## 논쟁

- 게이트웨이를 유지하면 프롬프트·응답 로그와 비용 분석을 볼 수 있고, 게이트웨이 속도 제한을 걸면 서버 재시작과 무관한 비용 상한이 생긴다. 하지만 지금은 속도 제한을 쓰지 않아 실제 이점은 로그뿐이다.
- 게이트웨이를 거치면 중간 단계와 관리할 토큰이 하나씩 늘고, 이번처럼 SDK의 헤더가 바뀌면 호환 문제가 생긴다. Unified Billing이 켜진 상태에서는 과금 경로가 조용히 바뀔 위험도 있다.
- 비용 상한은 서버의 하루 제한(ADR 0022)과 Console 지출 한도·잔액 확인(ADR 0020)으로 둔다. 일정 생성과 과금 경로가 하나로 모여 운영이 단순해진다는 점을 우선해 직접 호출을 택했다.
