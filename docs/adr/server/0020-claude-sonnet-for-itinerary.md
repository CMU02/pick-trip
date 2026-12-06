# 0020. AI 일정 생성은 Claude Sonnet 5.5, Max 요금제 API 크레딧으로 운영

- 상태: 채택
- 날짜: 2026-10-17
- 스택: server

## 이슈

AI 일정 생성에 쓸 모델과 비용 조달 방식을 정해야 한다.

## 결정

- Claude Sonnet 5.5를 Console API 키(`ANTHROPIC_API_KEY`)로 호출하고, Max 20x에 포함된 월 200달러 Console 크레딧으로 운영한다.
- 사고(thinking)가 켜진 채로 쓴다. `chatResponse()`에서 텍스트가 있는 결과를 골라 `BeanOutputConverter`로 파싱한다.
- 크레딧이 바닥나면 API가 즉시 멈추므로 Console 지출 한도와 잔액을 확인한다.

## 전제

OpenAI 크레딧이 부족하다.

## 제약

- 구독 로그인 토큰은 약관상 서버에서 쓸 수 없다.
- Sonnet 5.5는 `thinking: {type: "disabled"}`를 보내면 400이 난다. 끄려면 effort high 이하에서 `between_tools`만 쓸 수 있다.

## 논쟁

- `entity()`: Spring AI가 사고 블록을 텍스트 없는 첫 결과로 돌려줘, 빈 문자열을 파싱하다 실패한다.
