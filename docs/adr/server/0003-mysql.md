# 0003. MySQL 선택

- 상태: 채택
- 날짜: 2026-05-13
- 스택: server

## 이슈

데이터베이스를 정해야 한다.

## 결정

MySQL을 쓴다. 운영으로 옮길 때는 RDS MySQL을 쓸 예정이다. (운영 DB의 위치는 [0029](0029-mysql-container-on-ec2.md)에서 바꿨다)

## 논쟁

- 팀이 익숙하다.
- Docker Compose 로컬 환경 설정이 단순하다.
