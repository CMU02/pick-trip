# 0015. 고도 조회는 OpenTopoData srtm30m

- 상태: 채택
- 날짜: 2026-09-06
- 스택: server

## 이슈

도보 일정의 경사 페널티를 계산하려면 좌표의 고도를 조회해야 한다.

## 결정

OpenTopoData `srtm30m`을 쓴다. 부하가 커지면 자체 호스팅으로 옮기고 base-url만 바꾼다.

## 고려

VWorld, Open-Elevation, OpenTopoData

## 논쟁

- VWorld: 이슈에서 후보였지만 좌표→고도 REST API가 없다(3D DEM API는 2019년 종료).
- Open-Elevation: 데이터가 없는 좌표를 0m로 내려 고도 미상과 구분되지 않는다.
- OpenTopoData: 키 없이 좌표 100개를 1콜로 조회한다. 범위 밖은 null이라 폴백 판정이 명확하다.
