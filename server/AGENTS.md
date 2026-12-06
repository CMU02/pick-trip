# server — Spring Boot API 서버

> 이 문서의 코드·설정 파일 경로는 `server/` 기준이다. `.agents/`, `.claude/`, `.github/`, `docs/` 경로는 저장소 루트 기준이다. 공통 규칙은 루트 `AGENTS.md`를 본다.

## Introduce

PickTrip 서버는 서비스의 백엔드를 담당한다. 사용자가 선택한 지역 콘텐츠와 여행 조건을 AI에 전달해 일정을 생성하고, 이를 저장·공유하는 API를 제공한다.

## Tech Stack

정확한 버전은 `build.gradle`을 본다.

| 분류       | 기술                              |
|----------|---------------------------------|
| 언어       | Java 21                         |
| 프레임워크    | Spring Boot 4                   |
| 웹        | Spring MVC                      |
| 영속성      | Spring Data JPA / Hibernate     |
| DB       | MySQL                           |
| 빌드       | Gradle Wrapper                  |
| 코드 생성    | Lombok                          |
| 테스트      | JUnit 5 / Spring Boot Test      |
| 개발 DB 환경 | Docker Compose (`compose.yaml`) |

## Project Information

| title                 | path                                                          |
|-----------------------|---------------------------------------------------------------|
| 핵심 기능 (서버 책임)      | `.agents/docs/server/key-features.md`                                |
| 주요 사용 흐름            | `.agents/docs/server/key-usage-flow.md`                              |
| MVP 범위              | `.agents/docs/server/mvp-scope.md`                                   |
| 패키지 구조·도메인 책임      | `.agents/docs/server/architecture.md`                                |
| API 엔드포인트 초안        | `.agents/docs/server/api-endpoints.md`                               |
| 도메인 모델              | `.agents/docs/server/domain-model.md`                                |
| 지역별 콘텐츠 방향          | `.agents/docs/server/content-direction-by-region.md`                 |
| Gradle 사용 가이드       | `.agents/docs/server/package-manager-guide.md`                       |
| 고도 데이터 소스 선정      | `.agents/docs/server/elevation-source.md`                            |
| 로컬 실행·설정           | `README.md`                                                   |

## Convention

| title      | path                               |
|------------|------------------------------------|
| 코드 규칙 (JPA·Lombok 포함) | `.agents/rules/server/code-convention.md` |
| 테스트 규칙     | `.agents/rules/server/test-convention.md` |
| TraceId 규칙 | `.agents/rules/server/trace-id.md`        |

## Skills

| title              | path                                                      |
|--------------------|-----------------------------------------------------------|
| 예외 처리 패턴 (에러 응답 규약) | `.agents/skills/picktrip-error-handling/SKILL.md`         |
| 보안 체크리스트          | `.agents/skills/picktrip-security-checklist/SKILL.md`     |
| AI 일정 생성 연동        | `.agents/skills/picktrip-ai-integration/SKILL.md`         |
| TourAPI 수집·동기화     | `.agents/skills/picktrip-tour-api-sync/SKILL.md`          |
| Notion API 문서 업데이트  | `.agents/skills/picktrip-notion-api-docs/SKILL.md`        |

## Known Gotchas

### Java / Spring

- 공통 계층 패키지 이름은 `global`이 아니라 `gloal`이다.
- Spring Boot 4.x 기준이므로 `javax.*` 대신 반드시 `jakarta.*`를 사용한다.
  - 예: `javax.persistence.*` → `jakarta.persistence.*`
  - 예: `javax.validation.*` → `jakarta.validation.*`
- `@SpringBootTest`는 전체 컨텍스트를 로드하므로 단순 유닛 테스트에 남용하지 않는다.
- Mockito 사용 시 `@Mock` + `@InjectMocks` 조합을 사용한다. 통합 테스트에서 bean을 목킹할 때는 `@MockitoBean`을 쓴다 (Spring Boot 4.0 기준. `@MockBean` 대신 Spring Framework 제공 애너테이션을 쓴다).

### 보안

- JWT 토큰, OAuth Client Secret, DB 비밀번호는 `.env` 파일로 관리하며 Git에 커밋하지 않는다.
- API 응답에서 서버 내부 예외 메시지(`exception.getMessage()`)를 그대로 노출하지 않는다. 모든 API 예외는 `code`, `message`, `traceId` 형태로 응답한다(예외 처리 패턴 스킬).

## Decision Log

설계 결정과 이유는 `docs/adr/server/`에 ADR로 남긴다. 목록과 작성 형식은 `docs/adr/README.md`를 본다. 새 결정을 내리면 ADR을 추가한다.

## AI Constraints

루트 `AGENTS.md`의 "스택별 AI Constraints > server"를 따른다.
