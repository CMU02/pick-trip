# 모노레포 PR CI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 바뀐 스택만 검사하고 결과를 항상 `ci-ok` 하나로 모으는 GitHub Actions 워크플로 `ci.yml`을 만든다.

**Architecture:** `changes` job이 `dorny/paths-filter`로 스택별 변경 여부를 출력하고, `server`·`app`·`client` job은 그 출력으로 실행 여부를 정한다. `ci-ok`는 `if: always()`로 매번 실행되어 needs 결과에 `failure`·`cancelled`가 있으면 실패한다. 기존 `server-pr-check.yml`은 `server` job으로 옮기고 지운다.

**Tech Stack:** GitHub Actions, `actions/checkout@v7`, `actions/setup-java@v6`, `actions/setup-node@v7`, `actions/upload-artifact@v7`, `oven-sh/setup-bun@v2`, `dorny/paths-filter@v4`, actionlint 1.7.12(로컬 검사용)

**Spec:** `docs/superpowers/specs/2026-12-06-monorepo-ci-design.md`

## Global Constraints

- 워크플로 파일: `.github/workflows/ci.yml` 하나. job id는 `changes`, `server`, `app`, `client`, `ci-ok`(필수 검사 이름이 되므로 바꾸지 않는다).
- `ci-ok`는 어떤 경우에도 skipped가 되면 안 된다: `if: always()`.
- 트리거: `pull_request`(branches: `main`), `push`(branches: `main`).
- 동시성: `group: ci-${{ github.ref }}`, `cancel-in-progress: ${{ github.event_name == 'pull_request' }}`(main push는 취소하지 않는다 — 최종 리뷰 반영).
- 권한: `contents: read`, `pull-requests: read`.
- Bun 버전은 `oven-sh/setup-bun@v2`의 기본 동작(루트 `package.json`의 `packageManager`, 현재 `bun@1.4.3`)으로 정한다. 버전을 워크플로에 적지 않는다.
- Node 버전은 `actions/setup-node@v7`의 `node-version-file: package.json`(루트 `volta.node`, 현재 26.14.0)으로 정한다. client vitest의 `--no-webstorage`가 Node 25+에서만 동작하기 때문이다.
- `.md` 파일만 바뀐 경우는 스택 변경으로 보지 않는다(`predicate-quantifier: some-with-excludes` + `!**/*.md`).
- 저장소 ruleset, 배포 워크플로(`server-deploy.yml`, `app/.eas/workflows/*`)는 건드리지 않는다.
- 커밋·push는 사용자가 지시할 때만 한다. 커밋 메시지는 `.claude/skills/git-convention/SKILL.md` 형식, 출처 트레일러 없음.

## Review Focus

- `.md`만 바뀐 PR: 스택 job 3개가 모두 skipped이고 `ci-ok`는 success여야 한다. (Task 3 시나리오 5)
- `changes` job 자체가 실패: 스택 job이 skipped가 되어도 `ci-ok`는 failure여야 한다. (Task 1 Step 4의 판정 스크립트 시험)
- 루트 `bun.lock`만 바뀐 PR: `app`과 `client`가 둘 다 돌아야 한다. (Task 3 시나리오 4)
- `main` 직접 push(PR 없음): `paths-filter`가 직전 커밋 기준으로 판정해야 한다. (Task 3 시나리오 7)
- 한 스택 job 실패: 다른 스택이 성공해도 `ci-ok`는 failure여야 한다. (Task 3 시나리오 6)

---

### Task 1: `ci.yml` 골격 — `changes`, `server`, `ci-ok`

**Files:**
- Create: `.github/workflows/ci.yml`
- Delete: `.github/workflows/server-pr-check.yml`

**Interfaces:**
- Produces: `changes` job outputs `server`, `app`, `client` (문자열 `'true'`/`'false'`). Task 2의 job들이 `if: needs.changes.outputs.<스택> == 'true'`로 쓴다. `ci-ok`의 `needs` 목록에 Task 2가 `app`, `client`를 추가한다.

- [ ] **Step 1: actionlint 받기**

Run: `gh release download v1.7.12 --repo rhysd/actionlint --pattern '*windows_amd64.zip' --dir "$SCRATCH/actionlint"` 후 압축을 풀어 `actionlint.exe` 경로를 확인한다(`$SCRATCH`는 세션 scratchpad).
Expected: `actionlint.exe -version`이 `1.7.12`를 출력.

- [ ] **Step 2: `ci.yml` 작성**

- `changes` job: `actions/checkout@v7` → `dorny/paths-filter@v4`(id `filter`, `predicate-quantifier: some-with-excludes`). 필터:
  - `server`: `server/**`, `.github/workflows/ci.yml`, `!**/*.md`
  - `app`: `app/**`, `package.json`, `bun.lock`, `bunfig.toml`, `.github/workflows/ci.yml`, `!**/*.md`
  - `client`: `client/**`, `package.json`, `bun.lock`, `bunfig.toml`, `.github/workflows/ci.yml`, `!**/*.md`
  - job outputs: `server: ${{ steps.filter.outputs.server }}` 등 3개.
- `server` job: `needs: changes`, `if: needs.changes.outputs.server == 'true'`. 나머지(services mysql, steps, env, `working-directory: server`, 아티팩트 경로 `server/build/reports/tests/test/`)는 `server-pr-check.yml`에서 그대로 옮기고 액션 메이저만 `checkout@v7`, `setup-java@v6`, `upload-artifact@v7`로 올린다.
- `ci-ok` job: `needs: [changes, server]`, `if: always()`, 단계 하나:

```bash
for r in ${{ join(needs.*.result, ' ') }}; do
  case "$r" in failure|cancelled) echo "실패한 job이 있다: $r"; exit 1 ;; esac
done
echo "모든 job이 성공 또는 건너뜀"
```

- [ ] **Step 3: `server-pr-check.yml` 삭제 후 actionlint 실행**

Run: `actionlint.exe .github/workflows/ci.yml .github/workflows/server-deploy.yml`
Expected: 출력 없음, 종료 코드 0.

- [ ] **Step 4: `ci-ok` 판정 스크립트를 로컬에서 시험**

Step 2의 반복문을 `${{ ... }}` 대신 인자로 받는 셸 함수로 만들어 아래 입력을 넣는다.
Expected: `success skipped skipped` → 0, `skipped skipped skipped` → 0, `failure skipped skipped` → 1(changes 실패 경우), `success success cancelled` → 1, `success failure success` → 1.

- [ ] **Step 5: 커밋 (사용자 지시 시)**

```bash
git add .github/workflows/ci.yml .github/workflows/server-pr-check.yml
git commit -m "ci: 스택별 변경 감지와 ci-ok로 PR 검사 통합"
```

### Task 2: `app`·`client` job과 문서

**Files:**
- Modify: `.github/workflows/ci.yml`
- Modify: `.agents/docs/package-manager-bun.md` (버전 고정 표)

**Interfaces:**
- Consumes: Task 1의 `needs.changes.outputs.app`, `needs.changes.outputs.client`, `ci-ok`의 `needs` 목록.

- [ ] **Step 1: 두 job 추가**

공통 단계(두 job 모두): `actions/checkout@v7` → `actions/setup-node@v7`(`node-version-file: package.json`) → `oven-sh/setup-bun@v2`(입력 없음) → 저장소 루트에서 `bun install --frozen-lockfile`.

- `app`: `needs: changes`, `if: needs.changes.outputs.app == 'true'`, `app/`에서 `bunx tsc --noEmit` → `bun run lint` → `bun run test:run`.
- `client`: `needs: changes`, `if: needs.changes.outputs.client == 'true'`, `client/`에서 `bun run lint` → `bun run test` → `bun run build`.
- `ci-ok`의 `needs`를 `[changes, server, app, client]`로 바꾼다.

- [ ] **Step 2: actionlint 실행**

Run: `actionlint.exe .github/workflows/ci.yml`
Expected: 출력 없음, 종료 코드 0.

- [ ] **Step 3: job 명령을 로컬에서 그대로 실행**

Run(저장소 루트): `bun install --frozen-lockfile`, 이어서 `app/`에서 `bunx tsc --noEmit && bun run test:run`, `client/`에서 `bun run lint && bun run test && bun run build`.
Expected: 모두 종료 코드 0. app `bun run lint`는 Windows 작업 트리의 CRLF 때문에 로컬에서 실패할 수 있다(CI 체크아웃은 LF). 실패하면 `git ls-files --eol app | grep -c 'i/crlf'`가 0인지 확인해 저장소 내용은 LF임을 기록한다.

- [ ] **Step 4: `package-manager-bun.md` 버전 고정 표에 행 추가**

`| GitHub Actions (CI) | 따로 고칠 것 없음. ci.yml이 루트 package.json의 packageManager와 volta.node를 읽는다 |`

- [ ] **Step 5: 커밋 (사용자 지시 시)**

```bash
git add .github/workflows/ci.yml .agents/docs/package-manager-bun.md
git commit -m "ci: app·client PR 검사 job 추가"
```

### Task 3: 실제 GitHub에서 시나리오 검증

원격에 브랜치를 올리고 PR을 여는 외부 작업이라, 시작 전에 사용자 확인을 받는다. 시험용 브랜치와 PR은 끝나면 닫고 지운다.

**Files:** 없음(시험용 브랜치에만 변경)

- [ ] **Step 1: Task 1·2 커밋을 담은 브랜치로 draft PR 생성**

Expected: `ci.yml` 자체가 바뀌었으므로 `server`·`app`·`client`가 모두 돌고 `ci-ok` success.

- [ ] **Step 2: 시나리오별로 시험 브랜치에서 한 파일만 바꿔 draft PR을 열고 결과 확인**

| # | 바꾼 파일 | 기대 |
| --- | --- | --- |
| 1 | `server/` 아래 코드 파일 한 줄 | server만 실행, ci-ok success |
| 2 | `app/` 아래 코드 파일 한 줄 | app만 실행, ci-ok success |
| 3 | `client/` 아래 코드 파일 한 줄 | client만 실행, ci-ok success |
| 4 | 루트 `bunfig.toml` 주석 한 줄 | app·client 실행, ci-ok success |
| 5 | `app/README.md`만 | 스택 job 모두 skipped, ci-ok success |
| 6 | client 테스트 하나를 일부러 실패하게 수정 | client failure, ci-ok failure |

Run: `gh pr checks <PR번호> --watch`
Expected: 표의 기대와 같다. 시나리오마다 PR을 닫고 브랜치를 지운다.

- [ ] **Step 3: `main` push 시나리오(7) 확인**

Task 1·2를 `main`에 반영한 뒤(사용자 지시 시) push 실행을 본다.
Run: `gh run list --workflow ci.yml --branch main --limit 1`
Expected: 실행 성공, `ci-ok` success.

- [ ] **Step 4: 사용자에게 보고**

시나리오별 실행 결과와, ruleset에서 `ci-ok`를 필수 검사로 지정하는 방법(Settings → Rules → `main` ruleset → Require status checks → `ci-ok`)을 알린다.
