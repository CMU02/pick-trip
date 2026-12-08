# 패키지 매니저 가이드 (Bun)

app과 client는 `npm` / `npx` 대신 `bun` / `bunx`를 사용한다. server는 Gradle을 쓴다(`.agents/docs/server/package-manager-guide.md`).

## 버전 고정

Node 26, Bun 1.4.3을 쓴다. 버전을 바꿀 때는 아래를 함께 고친다.

Bun 1.4.4·1.4.5는 캐시가 빈 환경(EAS, Vercel)에서 isolated 설치를 하면 `panic: index out of bounds`로 죽는다(oven-sh/bun#49837). 이 수정이 들어간 릴리스가 나오기 전에는 1.4.3보다 올리지 않는다. 올린 뒤에는 Linux에서 빈 캐시로 `bun install --frozen-lockfile`을 돌려 확인한다.

| 위치 | 고정 방법 |
| --- | --- |
| 로컬 | 루트 `package.json`의 `volta.node`(스택은 `volta.extends`로 따른다), `packageManager` |
<<<<<<< HEAD
| Vercel (client) | `client/package.json`의 `engines.node`(프로젝트 설정보다 우선), `client/vercel.json`의 `installCommand` |
| EAS (app) | 빌드: `app/eas.json`의 `build.base`(`node`, `bun`). 워크플로: `app/.eas/workflows/*.yml`의 `defaults.tools`(`build.base`는 워크플로 작업에 적용되지 않는다) |
=======
| Vercel (client) | `client/package.json`의 `engines.node`(프로젝트 설정보다 우선), `client/vercel.json`의 `installCommand`(`npx -y bun@<버전>`. Vercel 이미지에서는 `bunx bun@<버전>`이 오류 없이 실패한다) |
| EAS (app) | `app/eas.json`의 `build.base`(`node`, `bun`) |
>>>>>>> origin/main
| GitHub Actions CI | 따로 고칠 것 없음. `.github/workflows/ci.yml`이 루트 `package.json`의 `packageManager`와 `volta.node`를 읽는다 |

## Workspaces 구조

저장소 루트 `package.json`이 `app`, `client`를 Bun workspaces로 묶는다.

- `bun install`은 루트나 스택 폴더 어디서 실행해도 루트 기준으로 두 스택을 함께 설치한다.
- 스크립트(`bun run dev` 등)는 각 스택 폴더에서 실행한다. 루트에서는 `bun run app <스크립트>`, `bun run client <스크립트>`로도 실행할 수 있다.
- 패키지 추가·삭제(`bun add`, `bun remove`)는 해당 스택 폴더에서 한다. 루트 `package.json`에는 husky처럼 저장소 전체에 쓰는 도구만 둔다.
- 설치 방식은 `isolated`다(`bunfig.toml`). app(React Native 때문에 React 19.1.0 고정)과 client(React 19.2.7)의 React 버전이 다르다. 루트로 끌어올리는 `hoisted` 방식은 React 두 벌을 섞어 client가 깨진다.
- isolated에서는 각 스택이 자기 `package.json`에 선언한 패키지만 import할 수 있다. 다른 패키지를 통해 딸려 온 패키지(예: `expo`가 가져오는 `@expo/vector-icons`)를 쓰려면 직접 의존성으로 추가한다.

## 설치

```bash
# macOS / Linux
curl -fsSL https://bun.sh/install | bash
```

```powershell
# Windows (PowerShell)
powershell -c "irm bun.sh/install.ps1 | iex"
```

Windows에서는 긴 경로를 켜야 한다. isolated 설치는 `node_modules\.bun\` 아래 깊은 경로를 써서 260자 제한에 걸린다(`react-native` 설치가 실패한다). 관리자 PowerShell에서 한 번 실행한다.

```powershell
New-ItemProperty -Path 'HKLM:\SYSTEM\CurrentControlSet\Control\FileSystem' -Name LongPathsEnabled -Value 1 -PropertyType DWORD -Force
```

설치 후 새 터미널을 열고(또는 `source ~/.bashrc` / `~/.zshrc`) 확인한다.

```bash
bun --version
node --version
```

## npm → bun 명령어 대응표

| npm / npx | bun / bunx |
| --- | --- |
| `npm install` | `bun install` |
| `npm install <패키지>` | `bun add <패키지>` |
| `npm install -D <패키지>` | `bun add -d <패키지>` |
| `npm uninstall <패키지>` | `bun remove <패키지>` |
| `npm run <스크립트>` | `bun run <스크립트>` |
| `npx <명령어>` | `bunx <명령어>` |

## 스택별 주요 스크립트

| 스택 | 명령 |
| --- | --- |
| app | `bun run start`(Expo 개발 서버), `bun run android`, `bun run ios`, `bunx biome check .`, `bunx biome check --write .` |
| client | `bun run dev`, `bun run build`, `bun run start`, `bun run lint`, `bun run format` |

## 패키지 추가

패키지를 추가할 때는 다음을 확인한다.

- 프레임워크 버전 호환 여부 (app: Expo·React Native, client: Next.js 16·React 19)
- 번들 크기
- client: Server Component에서 쓸 수 있는지, Client Component 전용인지
- 라이선스와 유지보수 상태

## lockfile

- `bun.lock`은 Bun이 관리하며 의존성 버전을 고정한다. 저장소 루트에 하나만 있다. 스택 폴더에 `bun.lock`이 생기면 커밋하지 않는다.
- 의존성 변경 없이 lockfile만 바뀌면 원인을 확인한다.
- npm, yarn, pnpm lockfile을 새로 추가하지 않는다.

공식 문서: https://bun.sh/docs
