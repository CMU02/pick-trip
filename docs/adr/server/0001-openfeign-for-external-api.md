# 0001. 외부 API 호출에 OpenFeign 사용

- 상태: 채택
- 날짜: 2026-05-13
- 스택: server

## 이슈

TourAPI, AI 같은 외부 API를 호출하는 방식을 정해야 한다.

## 결정

외부 호출은 OpenFeign으로 선언형으로 작성한다.

## 고려

OpenFeign, `RestTemplate`, `WebClient`

## 논쟁

- `RestTemplate`: 보일러플레이트가 많다.
- `WebClient`: 리액티브 전환 비용이 크다.
- OpenFeign: 인터페이스 선언만으로 외부 호출을 단순하게 쓴다.
