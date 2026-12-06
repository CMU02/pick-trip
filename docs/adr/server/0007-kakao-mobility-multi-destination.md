# 0007. 근처 콘텐츠 도로 거리에 Kakao Mobility 여러 목적지 길찾기 사용

- 상태: 채택
- 날짜: 2026-08-30
- 스택: server

## 이슈

근처 콘텐츠를 도로 거리로 정렬하려면 길찾기 API가 필요하다.

## 결정

Kakao Mobility 여러 목적지 길찾기를 쓴다. REST 키는 기존 Kakao 앱 키를 재사용한다.

## 고려

Kakao Mobility 여러 목적지 길찾기, Tmap

## 논쟁

- Kakao Mobility: 기준점에서 주변 N개 지점까지를 1콜로 조회한다.
- Tmap: 1:1 조회이고 별도 가입이 필요하다.
