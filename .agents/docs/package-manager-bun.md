# 패키지 매니저 가이드 (Bun)

app과 client는 `npm` / `npx` 대신 `bun` / `bunx`를 사용한다. 명령은 각 스택 폴더(`app/`, `client/`)에서 실행한다. server는 Gradle을 쓴다(`.agents/docs/server/package-manager-guide.md`).

## 설치

```bash
# macOS / Linux
curl -fsSL https://bun.sh/install | bash
```

```powershell
# Windows (PowerShell)
powershell -c "irm bun.sh/install.ps1 | iex"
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

- `bun.lock`은 Bun이 관리하며 의존성 버전을 고정한다. 각 스택 폴더에 있다.
- 의존성 변경 없이 lockfile만 바뀌면 원인을 확인한다.
- npm, yarn, pnpm lockfile을 새로 추가하지 않는다.

공식 문서: https://bun.sh/docs
