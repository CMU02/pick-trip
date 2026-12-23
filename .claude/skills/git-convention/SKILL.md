---
name: git-convention
description: Use when committing, branching, creating worktrees, or opening pull requests in this repository. Defines commit message format and types, branch naming, the worktree workflow, PR rules, and pre-commit checks for server, app and client.
---

# Git 규칙

server·app·client 공통 규칙이다. 스택별로 다른 것은 표로 구분한다.

> 명시적으로 요청받기 전까지 커밋하지 않는다. 명시적 지시 없이 `main`에 직접 커밋하거나 `git push`하지 않는다. 지시가 있으면 다시 확인하지 않고 진행한다.

## 1. 커밋 타입

| 타입 | 사용 시점 |
| --- | --- |
| `feat` | 새로운 기능 추가 |
| `fix` | 버그 수정 |
| `docs` | 문서 변경 |
| `style` | 동작과 무관한 포맷 변경 |
| `refactor` | 동작 변경 없는 구조 개선 |
| `test` | 테스트 추가 또는 수정 |
| `chore` | 빌드, 패키지, 설정 등 기타 작업 |
| `perf` | 성능 개선 |
| `ci` | CI 설정 또는 스크립트 변경 |
| `release` | 릴리스 작업 |

## 2. 커밋 메시지

```text
<type>(optional scope): <title>

(선택) 본문 — 무엇이 아니라 왜 바꿨는지

(선택) 푸터 — 관련 이슈 번호(#<issue_number>), breaking change
```

- 제목은 한국어로 쓰고, 끝에 마침표를 붙이지 않는다.
- 본문은 **왜**를 설명한다. 무엇을 바꿨는지는 diff가 말해 준다.
- DB 스키마 변경, API 변경은 본문에 이유를 적는다.
- 브랜치 이름에서 이슈 번호를 읽어 푸터에 `#<issue_number>`로 참조한다.

```text
# 좋음 — 의도가 보인다
fix(auth): 소셜 로그인 시작 URL에 client=app 파라미터 추가

백엔드가 state에 클라이언트 타입을 실어 분기하도록 바뀌어,
앱이 모바일 클라이언트임을 알려야 콜백이 커스텀 스킴으로 돌아온다.

# 나쁨 — diff를 되풀이한다
authService.ts 수정
```

**예시**

```text
feat(auth): 카카오 OAuth 로그인 API 추가
fix(content): 지역 코드 검증 누락 수정
test(itinerary): 일정 생성 입력 검증 테스트 추가
chore: MySQL Docker Compose 설정 추가
```

## 3. 논리 단위로 커밋

1. `git status`, `git diff`로 변경을 파악한다.
2. 관련 변경끼리 묶고 위 타입으로 분류한다. 각 묶음은 그 자체로 완결된 단위여야 한다.
3. 가장 핵심인 변경부터 `git add <관련 파일>`로 골라 스테이징해 커밋한다.
4. `git log --oneline -10`, `git status`로 결과와 남은 변경을 확인한다.

- 목적이 다른 변경은 별도 커밋으로 나눈다. 포맷 변경과 동작 변경, 리팩터링과 기능 작업을 섞지 않는다. 변수 이름 변경 같은 사소한 정리는 함께 실어도 된다.
- 문서 변경과 코드 변경은 가능하면 분리한다.
- 민감 파일(`.env`, credentials, 토큰)은 커밋하지 않는다.
- 크기 기준: ~100줄은 리뷰·되돌리기 쉽고, ~300줄은 한 논리 변경으로 허용, ~1000줄이면 나눈다. 단, 토큰 이름 변경·import 경로 갱신 같은 **기계적 치환**은 줄 수와 무관하게 나누지 않는다. 중간 커밋이 컴파일되지 않기 때문이다. 이런 변경도 설계 변경과 섞지 않는다.

## 4. 커밋 전 확인

공통:

```sh
git diff --staged
git diff --staged | grep -iE "password|secret|api[_-]?key|token"   # secret 스캔
```

| 스택 | 확인 명령 (각 스택 폴더에서) |
| --- | --- |
| server | `.\gradlew.bat test` (macOS/Linux: `./gradlew test`) |
| app | `bunx tsc --noEmit`, `bun run lint`, `bun run test:run` |
| client | `bun run lint`, `bun run build`, `bun run test` |

루트 `.husky/`에 커밋 메시지 검사·Biome 검사(스테이징된 app·client만)·push 전 테스트(바뀐 app·client만) 훅이 정의되어 있다. server 테스트는 어떤 훅도 돌리지 않는다. `bun install`을 하면 루트 `prepare`가 훅을 설치한다. 훅이 동작하든 안 하든 위 명령은 직접 돌린다. 훅이 막으면 `--no-verify`로 우회하지 말고 원인을 고친다.

### 체크리스트

- [ ] 커밋 하나가 논리적으로 한 가지 일만 한다
- [ ] 메시지가 왜를 설명하고 타입 규칙을 따른다
- [ ] 테스트가 통과한다
- [ ] diff에 secret이 없다
- [ ] 포맷 변경과 동작 변경이 섞이지 않았다

## 5. 작업 요약

작업이 끝나면 요약을 보고한다. **일부러 건드리지 않은 것** 항목이 가장 중요하다. 문제를 알아챘지만 범위를 지켰다는 것을 보여 준다.

```text
CHANGED:
- services/authService.ts: 인가 시작 URL에 client=app 추가

DELIBERATELY UNTOUCHED:
- services/apiClient.ts: 같은 CRLF 문제가 있지만 저장소 전체 문제라 범위 밖

NEEDS CONFIRMATION:
- nonce는 서버가 state 기준으로 관리하므로 앱 변경이 필요 없다 — 백엔드 구현으로 확인 필요
```

---

# 브랜치

- `main`에 직접 커밋하지 않는다. 모든 작업은 새 브랜치에서 한다.
- 브랜치 이름은 `<type>/<issue_number>`다. `type`은 위 커밋 타입(소문자)과 `hotfix`를 쓴다.
  - 예: `feat/42`, `fix/57`, `refactor/13`, `docs/9`, `chore/24`, `hotfix/61`
- 관련 이슈가 없으면 먼저 이슈를 만들고 그 번호로 브랜치를 만든다.
- 한 브랜치는 하나의 목적만 담는다. 범위는 `.agents/rules/branch-focus.md`를 따른다.
- `hotfix`는 `main`의 긴급 버그용이며 곧바로 `main`에 병합한다.
- 병합된 브랜치는 삭제한다.

---

# Worktree 작업 흐름

작업은 메인 작업 폴더가 아니라 **별도 worktree**에서 한다. 메인 작업 폴더를 `main`에 둔 채 병렬로 작업할 수 있고, 실패한 시도를 통째로 버리기 쉽다.

```
main ─┬─→ feat/42 ───────────────────── (로컬 병합) ──→ push ──→ PR
      └─→ feat/42-work  (여기서 작업·커밋) ──┘
```

### 1. 작업 브랜치와 worktree 만들기

```sh
git switch main
git branch feat/42
git worktree add ../picktrip-feat-42 -b feat/42-work feat/42
```

- worktree 브랜치 이름은 `<작업 브랜치>-work`다.
- `feat/42/work`처럼 중첩하지 않는다. `feat/42`가 브랜치이면서 디렉터리일 수 없어 ref 충돌이 난다.
- worktree 폴더는 저장소 밖 형제 경로에 둔다. 저장소 안에 두면 Metro 파일 감시자와 빌드 도구가 두 번 훑는다.

### 2. worktree에서 작업

`cd ../picktrip-feat-42`로 이동해 논리 단위로 커밋한다. 커밋은 `feat/42-work`에 쌓인다.

### 3. 작업 브랜치로 로컬 병합

```sh
cd -                       # 메인 작업 폴더
git switch feat/42
git merge --ff-only feat/42-work
```

fast-forward가 실패하면 `feat/42`가 예상과 다르게 움직인 것이다. merge 커밋으로 덮지 말고 원인을 찾는다.

### 4. worktree 정리

```sh
git worktree remove ../picktrip-feat-42
git branch -d feat/42-work
```

### 5. push와 PR

자동화는 로컬 병합까지만 한다. push와 PR 생성은 작성자가 결과를 확인한 뒤 직접 하거나, 명시적으로 요청할 때만(예: `/pr`) 한다.

```sh
git push -u origin feat/42
```

### worktree 주의사항

worktree에는 추적되지 않는 파일이 따라오지 않는다. 문서만 바꾸는 작업이면 아래 준비는 건너뛴다.

| 스택 | 실행하려면 |
| --- | --- |
| 공통 | `.env` 복사 (추적되지 않음) |
| app | `bun install` (app·client가 함께 설치된다), app에서 `bun expo prebuild` (`android/`는 gitignore 대상) |
| client | `bun install` (app·client가 함께 설치된다) |
| server | 별도 준비 없음 (Gradle Wrapper가 의존성을 받는다) |

---

# Pull Request

- PR 본문은 `.github/pull_request_template.md`를 따른다 (`작업 내용`, `관련 이슈: Closes #<issue_number>`, `테스트 플랜`).
- 제목은 변경을 한눈에 전한다. 예: `fix: 로그인 실패 시 에러메시지 개선`
- 설명에 변경 목적, 주요 변경, API 변경 여부, DB 스키마 변경 여부, 테스트·검증 방법, 리뷰 요청 포인트를 적는다.
- 리뷰하기 어려운 큰 변경은 나누고, 무관한 파일 변경과 포맷 변경은 별도 PR로 뺀다.

### 리뷰

- 작성자가 변경 의도와 주의할 점을 먼저 설명한다.
- 리뷰어는 스타일만이 아니라 로직, 성능, 유지보수성을 본다. 핵심 로직과 엣지 케이스를 확인한 뒤 승인한다.
- 코멘트는 구체적으로 쓰고 감정적 표현을 피한다.

### 병합 기준

- 다른 팀원 1명 이상의 Approve를 받는다.
- 필요한 테스트(스택별 위 확인 명령)가 통과한다.
- 모든 리뷰 코멘트가 해결되었다.
- 기능 검증이 필요한 변경은 검증 방법을 남긴다.
- 민감 파일이 포함되지 않았다.
- 병합 방식은 **Merge Commit**이다. 충돌은 작업 브랜치에서 해결하고 다시 테스트한 뒤 병합한다.
- 병합 후 관련 이슈를 닫는다.

---

# 위험 신호

- 커밋하지 않은 큰 변경이 쌓인다
- "수정", "업데이트", "기타" 같은 커밋 메시지
- 포맷 변경과 동작 변경이 섞였다
- `node_modules/`, `.env`, 빌드 산출물이 커밋에 들어갔다
- 작업 브랜치가 `main`에서 크게 벌어졌다
- 공유 브랜치에 force push
- 정리하지 않은 worktree 브랜치가 쌓인다

| 이런 생각 | 실제 |
| --- | --- |
| "기능 끝나면 한 번에 커밋하자" | 거대한 커밋 하나는 리뷰도, 디버깅도, 되돌리기도 어렵다 |
| "메시지는 별로 중요하지 않다" | 메시지는 문서다. 다음 사람(과 에이전트)이 왜 바뀌었는지 알아야 한다 |
| "나중에 squash하자" | squash는 작업의 흐름을 지운다. 처음부터 깔끔하게 쌓는다 |
| "나중에 나누자" | 큰 변경은 리뷰·배포·되돌리기가 모두 어렵다. 올리기 전에 나눈다 |
| "포맷도 같이 고치자" | 포맷 diff 속에 묻힌 동작 변경은 아무도 보지 못한다 |
