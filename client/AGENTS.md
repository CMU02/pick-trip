# client — Next.js 웹 클라이언트

> 이 문서의 코드·설정 파일 경로는 `client/` 기준이다. `.agents/`, `.claude/`, `.github/`, `docs/` 경로는 저장소 루트 기준이다. 공통 규칙은 루트 `AGENTS.md`를 본다.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes - APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.

<!-- END:nextjs-agent-rules -->


## Introduce

Pick Trip의 웹 클라이언트다. 이 폴더는 사용자가 지역 콘텐츠를 탐색하고, 바구니처럼 원하는 콘텐츠를 선택하고, 여행 조건을 입력해 현실적인 일정 생성 결과를 확인하는 브라우저 경험을 담당한다. 백엔드 API는 `server/`가 제공하며, client는 화면, 라우팅, 클라이언트 상태, API 호출 경계, 접근성, 반응형 UI 품질을 책임진다.

## Tech Stack

정확한 버전은 `package.json`을 본다.

| 분류          | 기술                      |
| ------------- | ------------------------- |
| 언어          | TypeScript 6              |
| 프레임워크    | Next.js 16 App Router     |
| UI            | React 19                  |
| 스타일링      | Tailwind CSS 4            |
| 패키지 매니저 | Bun                       |
| 린터 / 포맷터 | Biome 2                   |
| 컴파일 최적화 | React Compiler            |

## Required Reading

코드를 수정하기 전에 작업 범위에 맞는 문서를 먼저 읽는다.

| 상황                                   | 먼저 읽을 문서                                                                                                                                                   |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 라우트, 레이아웃, App Router 파일 추가 | `node_modules/next/dist/docs/01-app/01-getting-started/02-project-structure.md`, `node_modules/next/dist/docs/01-app/01-getting-started/03-layouts-and-pages.md` |
| Server/Client Component 경계 변경      | `node_modules/next/dist/docs/01-app/01-getting-started/05-server-and-client-components.md`                                                                       |
| 데이터 패칭, 로딩, 스트리밍 변경       | `node_modules/next/dist/docs/01-app/01-getting-started/06-fetching-data.md`, `node_modules/next/dist/docs/01-app/01-getting-started/08-caching.md`               |
| 환경변수 추가                          | `node_modules/next/dist/docs/01-app/02-guides/environment-variables.md`                                                                                          |
| 이미지 처리                            | `node_modules/next/dist/docs/01-app/01-getting-started/12-images.md`                                                                                             |
| Next 설정 변경                         | `node_modules/next/dist/docs/01-app/03-api-reference/05-config/01-next-config-js/index.md`                                                                       |

## Project Information

| title                | path                                                       |
| -------------------- | ---------------------------------------------------------- |
| 핵심 기능            | `.agents/docs/client/key-features.md`                             |
| 주요 사용 흐름       | `.agents/docs/client/key-usage-flow.md`                           |
| MVP 범위             | `.agents/docs/client/mvp-scope.md`                                |
| API 연동 방향        | `.agents/docs/client/api-integration.md`                          |
| 지역별 콘텐츠 방향   | `.agents/docs/client/content-direction-by-region.md`              |
| 예외 처리 흐름       | `.agents/docs/client/error-handling-flow.md`                      |
| 정보 보안 보완 방안  | `.agents/docs/client/measures-to-enhance-information-security.md` |
| 로컬 실행·스크립트   | `README.md`                                                |

## Convention

| title          | path                               |
| -------------- | ---------------------------------- |
| 코드 규칙      | `.agents/rules/client/code-convention.md` |
| 파일 구조 규칙 (현재 구조 포함) | `.agents/rules/client/file-structure.md`  |
| 테스트 규칙    | `.agents/rules/client/test-convention.md` |
| Biome 설정     | `biome.json`                       |

## Next.js 16 Gotchas

- `page.tsx`, `layout.tsx`는 기본적으로 Server Component다. 이벤트 핸들러, `useState`, `useEffect`, `window`, `localStorage`가 필요할 때만 파일 최상단에 `"use client"`를 둔다.
- `"use client"` 파일이 import하는 모든 모듈은 클라이언트 번들 후보가 된다. 큰 화면 전체보다 작은 상호작용 컴포넌트에만 붙인다.
- Dynamic route의 `params`, `searchParams`는 Promise 타입으로 다룬다. 필요하면 `PageProps<'/route'>`와 `LayoutProps<'/route'>` 전역 helper를 사용한다.
- 비밀 값은 Server Component, Route Handler, 서버 전용 모듈에서만 사용한다. 브라우저에 공개해도 되는 값만 `NEXT_PUBLIC_` 접두사를 붙인다.
- `fetch`는 기본적으로 캐시되지 않는다. 캐시가 필요한 요청은 Next.js 16 문서의 `use cache`, revalidation, streaming 규칙을 확인한 뒤 적용한다.
- `next-env.d.ts`, `.next/`는 도구가 관리한다. 의도 없이 직접 편집하지 않는다.

## AI Constraints

루트 `AGENTS.md`의 "스택별 AI Constraints > client"를 따른다.
