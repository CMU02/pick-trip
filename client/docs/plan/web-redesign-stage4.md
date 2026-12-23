# 웹 개편 4단계: 탐색·상세·바구니·일정 화면 (#293)

랜딩, 홈, 모아보기, 채팅에 먼저 적용한 모습을 나머지 화면에 맞춘다. 5차 시안에서 확정한 구성을 따르되, 지금 있는 기능과 이동 흐름은 그대로 둔다.

## 공통 토대

| 부품 | 쓰임 |
| --- | --- |
| `globals.css`의 `:root` | 새 색·모서리 값. 화면에 색을 직접 적지 않고 토큰(`bg-muted`, `text-muted-foreground`, `border-border`, `bg-primary`)을 쓴다 |
| `components/PageHeading.tsx` | 화면 제목(h1)과 설명, 오른쪽 버튼. `PAGE_CLASS`는 본문 너비와 여백 |
| `components/surfaceStyles.ts` | `CARD_CLASS`, `CARD_HEAD_CLASS`, `SMALL_BUTTON_CLASS`, `FOCUS_CLASS` |
| `components/ui/button.tsx` | 기본 버튼. 화면마다 주된 행동 하나만 빨간색(`default`), 나머지는 `outline` |
| `components/RegionSelect.tsx`, `lib/regions.ts` | 검색하는 지역 선택, 지역 묶음, 문장에 넣을 지역 이름 |
| `components/LinkPending.tsx` | 상세로 가는 글자 링크의 이동 중 표시 |

## 모습 규칙

- 글자 굵기는 400·500·600만 쓴다. 제목은 크기로 구분한다. `font-extrabold`, 대문자 라벨(`EXPLORE`, `STEP 3`), 넓은 자간은 없앤다.
- 그라데이션 배경, 색 있는 그림자, 큰 빨간 면, 제목 앞의 빨간 막대, 아이콘을 담은 분홍 원은 없앤다. 빨강은 주된 버튼, 지도 핀 번호, 현재 위치에만 쓴다.
- 카드는 `CARD_CLASS`, 모서리 안쪽은 바깥보다 작게. 카드 안에 다시 카드를 넣지 않고 선으로 나눈다.
- 이름과 값은 `dl`로 쓰고 줄마다 선을 긋는다(시안의 이용 정보, 여행 조건).
- 여백은 4의 배수. 본문은 두 열(`lg:grid-cols-[minmax(0,1fr)_348px]`, 간격 32px), 좁으면 한 열.
- 움직임은 나타날 때 한 번, 상태가 바뀔 때만. `prefers-reduced-motion`을 지킨다. `transition-all`은 쓰지 않는다.
- 문구는 해요체, 짧게. 느낌표와 이모지는 쓰지 않는다.
- 390px부터 1920px까지 가로로 넘치지 않는다. 누르는 곳은 모바일에서 44px 이상.
- 지역 이름과 개수를 코드에 고정하지 않는다.

## 화면별 작업

| 단위 | 화면 | 핵심 |
| --- | --- | --- |
| A 목록 | `/explore`, `/contents`, `/favorites`, `/dashboard/for-you`, 바구니 패널 | 제목 옆 지역 선택, 검색과 분류를 한 줄로, 카드에 담기 버튼, 오른쪽에 지도와 바구니 |
| B 상세 | `/contents/[id]` | 경로 표시, 제목 옆 찜·공유·담기, 왼쪽 사진·소개·근처 장소, 오른쪽 이용 정보·위치·방문자 |
| C 조건·바구니 | `/basket`, `/select/conditions` | 담은 곳을 순서 번호가 있는 목록으로, 오른쪽에 여행 조건과 만들기 |
| D 일정 | `/itinerary`, `/itineraries`, `/share/[id]` | 만들기 전 화면은 시간표와 조건, 결과는 왼쪽 시간표와 오른쪽 지도 |
| E 나머지 | `/faq`, `/mypage`, 약관, 로그인, 고정 문구 | 새 색으로 맞추고 지역 이름을 지역 목록에서 읽기 |

## 바꾸지 않는 것

- 주소, 이동 순서(조건 → 담기 → 만들기), API 요청, 저장 방식, 로그인 처리
- 여정 도중 상태를 지키는 코드(자동 생성 재개, 저장 전 편집, 바구니 비우기)
- 해외 사진 주소를 위한 CSP. 해외 지역을 넣을 때 따로 승인을 받는다

## 확인

- `bun run lint`, `bun run build`, `bun run test`
- 390, 768, 1024, 1440, 1920px에서 가로 넘침과 콘솔 오류
- 탐색 → 담기 → 조건 → 만들기 → 순서 바꾸기 → 저장 → 공유를 로그인 전후로 따라가기
- 지역 20곳에서 지역을 검색해 고르기
