# 모노레포 PR CI 설계

## 의도

server·app·client가 한 저장소로 합쳐졌지만 PR 검사는 server만 돈다. app·client는 로컬 pre-push 훅에만 의존한다. 바뀐 스택만 검사하되, 결과를 하나의 체크(`ci-ok`)로 모아 나중에 "CI 통과 필수" 규칙을 걸 수 있게 한다. 관리는 사실상 한 명이 하고, 팀원 PR을 막는 안전장치가 필요하다.

## 목표

- 바뀐 스택의 job만 실행한다.
- `ci-ok`는 모든 PR·push에서 반드시 실행되고 결과를 낸다. 문서만 바뀌어 스택 job이 전부 건너뛰어도 `ci-ok`는 성공으로 끝난다.
- server PR 검사를 이 워크플로로 옮기고 `server-pr-check.yml`은 지운다.

## 하지 않는 것

- 저장소 ruleset에 `ci-ok`를 필수 검사로 지정하는 일. CI가 안정적으로 돈 뒤 사용자가 직접 한다.
- 배포 복구(GHCR 권한, AWS OIDC 역할, EAS 재연결, Vercel 연결). 다음 작업으로 다룬다.
- 배포 워크플로(`server-deploy.yml`, `app/.eas/workflows/*`) 변경.

## 실패로 보는 것

- `ci-ok`가 건너뛰어지거나(skipped) 결과를 내지 않는 경우. 필수 검사로 걸었을 때 PR이 영원히 대기한다.
- 스택 job이 실패·취소됐는데 `ci-ok`가 성공하는 경우.

## 접근

| | 내용 | 결과 |
| --- | --- | --- |
| A. 스택별 워크플로 + `paths` | 가장 단순 | 필수 검사를 걸면 안 바뀐 스택의 체크가 영원히 대기한다. 탈락 |
| C. 스택별 워크플로, 항상 실행 + 내부에서 조기 종료 | 파일은 스택별 | 변경 판정 코드가 파일마다 반복된다. 탈락 |
| **B. 워크플로 하나 + 변경 감지 + `ci-ok`** | 한 곳에서 관리, 필수 검사 하나로 충분 | **채택.** 관리자가 한 명이라 파일 하나가 더 편하다 |

## 설계

파일: `.github/workflows/ci.yml`

- 트리거: `main` 대상 `pull_request`, `main` `push`(직접 push가 잦아 그때도 결과를 받는다 — 구현자 판단으로 추가).
- 동시성: 같은 ref의 새 실행이 오면 진행 중인 실행을 취소한다. 단 `main` push는 취소하지 않는다(취소된 커밋의 변경이 끝내 검사되지 않는다 — 최종 리뷰 반영).
- `changes` job: 바뀐 경로로 스택별 실행 여부를 출력한다.

| 출력 | 경로 |
| --- | --- |
| `server` | `server/**` |
| `app` | `app/**`, 루트 `package.json`·`bun.lock`·`bunfig.toml` |
| `client` | `client/**`, 루트 `package.json`·`bun.lock`·`bunfig.toml` |
| 전체 | `.github/workflows/ci.yml` |

  `.md` 파일만 바뀐 경우는 스택 변경으로 보지 않는다.

- `server` job: 기존 `server-pr-check.yml` 내용 그대로(MySQL 8.0 서비스, JDK 21, `./gradlew build -x test`, `./gradlew test`, 리포트 업로드).
- `app` job: Bun 설치(루트 `package.json`의 `packageManager`에서 버전을 읽는다) → `bun install --frozen-lockfile` → `bunx tsc --noEmit` → `bun run lint` → `bun run test:run` (`app/`에서).
- `client` job: 같은 설치 → `bun run lint` → `bun run test` → `bun run build` (`client/`에서).
- `ci-ok` job: `needs`에 `changes`·`server`·`app`·`client`를 두고 `if: always()`로 항상 실행한다. needs 중 `failure` 또는 `cancelled`가 하나라도 있으면 실패, 나머지(`success`, `skipped`)면 성공.

## 구현자에게 남긴 것

- 변경 감지 도구 선택(`dorny/paths-filter` 등 또는 `git diff` 스크립트).
- 액션 버전. Node 20 지원 종료 경고가 나오므로 현재 메이저를 확인해 쓴다.
- Bun 설치 시 캐시 사용 여부.

## 검증

경로별 테스트 PR(또는 브랜치 push)로 확인한다: server만, app만, client만, 루트 `bun.lock`만, `.md`만, `ci.yml`만. 각 경우 기대한 job만 돌고 `ci-ok`가 항상 결과를 내는지 본다. 스택 job 하나를 일부러 실패시켜 `ci-ok`가 실패하는지도 본다.
