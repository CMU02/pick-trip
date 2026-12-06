# Pick Trip

경상도 소도시(하동, 영주, 예천)의 지역 콘텐츠를 사용자가 고르면 AI가 현실적인 여행 일정으로 조립해 주는 서비스의 모노레포다.

| 폴더 | 스택 | 스택 문서 |
|------|------|------|
| `server/` | Spring Boot API 서버 (Java 21, Gradle) | `server/AGENTS.md` |
| `app/` | Expo(React Native) 모바일 앱 (Bun) | `app/AGENTS.md` |
| `client/` | Next.js 웹 클라이언트 (Bun) | `client/AGENTS.md` |

작업 전에 이 문서의 공통 절과, 수정할 파일이 속한 스택의 `AGENTS.md`를 먼저 읽는다. 스택별 문서·규칙은 `.agents/docs/<스택>/`, `.agents/rules/<스택>/`에 있다.

# 공통

## 서비스 소개

경상도 내 상대적으로 덜 알려진 하동, 영주, 예천을 중심으로 음식, 축제, 관광지, 문화, 자연 콘텐츠를 소개하고, 사용자가 원하는 콘텐츠를 직접 고르면 AI가 여행 날짜와 동행 조건에 맞춰 현실적인 일정으로 조립해 준다. 핵심은 단순한 여행지 추천이 아니라 사용자가 고른 콘텐츠를 일정으로 조립하는 것이다. 추후 다른 지역으로 확장할 계획이다.

비로그인 사용자도 콘텐츠를 탐색할 수 있으며, 일정 저장·공유는 소셜 로그인(Kakao, Google) 사용자에게만 제공한다.

### 배경

- 국내 여행자는 유명 관광지에 집중된다. 하동, 영주, 예천처럼 고유한 음식·자연·문화·축제 자원을 가진 지역은 정보가 흩어져 있어 처음 방문하는 사용자가 매력을 한눈에 파악하기 어렵다.
- 특히 가족 여행자는 유명도보다 이동 동선, 주차, 식사 시간, 아이·부모님 동반 가능성, 운영시간, 날씨 대안 같은 현실적인 조건을 중요하게 본다.
- 기존 지도 서비스나 블로그는 개별 장소 정보는 주지만 사용자의 선택을 실제 일정으로 연결하지 못한다. 이 서비스는 지역 콘텐츠 탐색과 AI 일정 생성을 하나의 흐름으로 연결해 이 문제를 해결한다.

## 공통 문서·규칙

세 스택이 공유하는 제품 정의와 규칙이다. 스택별 문서는 이 내용을 반복하지 않고 스택 관점만 다룬다.

| title | path |
| --- | --- |
| 핵심 기능 | `.agents/docs/product/key-features.md` |
| 주요 사용 흐름 | `.agents/docs/product/key-usage-flow.md` |
| MVP 범위 (목표·공통 제외 기능) | `.agents/docs/product/mvp-scope.md` |
| 지역별 콘텐츠 방향 | `.agents/docs/product/content-direction-by-region.md` |
| Bun 가이드 (app·client) | `.agents/docs/package-manager-bun.md` |
| Git 규칙 (커밋·브랜치·worktree·PR) | `.claude/skills/git-convention/SKILL.md` (스킬) |
| 브랜치 포커스 | `.agents/rules/branch-focus.md` |
| 설계 결정 기록 (ADR) | `docs/adr/README.md` |

## 공통 AI Constraints

- `.env` 파일, 토큰, OAuth secret, API key, 비밀번호가 포함된 파일은 Git에 커밋하지 않는다. 사용자가 요청해도 먼저 위험을 경고하고 확인을 받는다. 한 번 push된 secret은 원격 이력에 남기 때문이다.
- `main` 브랜치 직접 커밋과 `git push`는 사용자가 명시적으로 지시했을 때만 한다. 지시가 있으면 다시 확인하지 않고 진행한다.
- 작업 브랜치(`<type>/<이슈 번호>`)에서는 그 이슈 범위의 작업만 한다. 범위를 벗어난 요청은 진행하지 말고 새 브랜치를 안내한다(`.agents/rules/branch-focus.md`). `main`에서는 적용하지 않는다.

## 스택별 AI Constraints

스택 문서는 그 폴더 파일을 열 때에야 읽히므로, 계획 단계부터 지켜야 하는 금지 규칙은 여기에 둔다. 아래 행동은 하지 않는다. 사용자가 명시적으로 요청하면 위험을 경고하고 확인을 받은 뒤에만 진행한다.

### server

- Entity 클래스에 `@Setter`, `@Data` 어노테이션 추가
- Controller 메서드에서 Entity를 직접 반환 (`return entity`)
- Controller 레이어에 `@Transactional` 추가
- `application-prod.yaml`에 `ddl-auto: create` 또는 `ddl-auto: create-drop` 설정
- 예외 처리 없이 외부 API(TourAPI, AI, OAuth) 호출 코드 작성
- DB 스키마 변경 (컬럼 삭제, 타입 변경)
- 기존 API 응답 구조 변경 (하위 호환성 파괴)
- 패키지 구조 대규모 이동·리팩터링

### client

- 서버 전용 secret을 `NEXT_PUBLIC_` 환경변수로 노출
- `node_modules`, `.next`, 빌드 산출물 직접 편집
- 공개 API 응답 구조 변경
- 인증/토큰 저장 방식 변경
- 라우트 구조 대규모 이동
- 패키지 매니저 변경
- Next.js 설정, React Compiler, TypeScript strict 설정 변경

## 이슈 생성

이슈를 생성할 때는 작업 성격에 맞는 `.github/ISSUE_TEMPLATE/` 템플릿을 골라 그 구조(제목 접두사, 라벨, 섹션)대로 작성한다.

| 작업 성격                           | 템플릿                                      | 제목 접두사 | 라벨      |
| ----------------------------------- | ------------------------------------------- | ----------- | --------- |
| 버그 제보                           | `.github/ISSUE_TEMPLATE/bug_report.md`      | `[Bug]`     | `bug`     |
| 새로운 기능 제안                    | `.github/ISSUE_TEMPLATE/feature_request.md` | `[Feature]` | `feature` |
| 구현, 개선, 조사 등 구체적 작업     | `.github/ISSUE_TEMPLATE/task.md`            | `[Task]`    | `task`    |
| 설정, 의존성, 문서 정리 등 유지보수 | `.github/ISSUE_TEMPLATE/chore.md`           | `[Chore]`   | `chore`   |

- 대상 스택 라벨(`server`, `app`, `client`)을 함께 붙인다.
- 어떤 템플릿이 적절한지 모호하면 사용자에게 확인한다.
- 템플릿의 섹션을 임의로 생략하지 않고, 빈 항목은 실제 내용으로 채운다.

## PR 생성

PR을 생성할 때는 `.github/pull_request_template.md` 형식을 따른다.

- `작업 내용`: 무엇을 변경했는지 요약한다.
- `관련 이슈`: `Closes #<이슈 번호>` 형태로 연결한다.
- `테스트 플랜`: 변경을 어떻게 검증했는지 구체적으로 남긴다.
- 병합 방식은 Merge Commit을 기본으로 한다. (`.claude/skills/git-convention/SKILL.md` 참고)
