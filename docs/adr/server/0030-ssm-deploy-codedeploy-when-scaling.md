# 0030. 서버 배포는 SSM Run Command를 유지하고, 서버를 두 대 이상으로 늘릴 때 CodeDeploy로 바꾼다

- 상태: 채택
- 날짜: 2026-12-24
- 스택: server

## 이슈

AWS에는 CodeDeploy 같은 배포 전용 서비스가 있지만, 서버는 GitHub Actions에서 SSM Run Command로 배포하고 있다. 지금 방식을 유지할지, 바꾼다면 언제 무엇으로 바꿀지를 정해야 한다(#347).

## 결정

- EC2 한 대로 운영하는 동안은 SSM Run Command 배포를 유지한다.
- API 서버를 두 대 이상으로 늘릴 때 AWS CodeDeploy로 바꾼다.

## 전제

- API 서버는 EC2 한 대에서 Docker 컨테이너로 돌고, nginx가 앞에서 요청을 받는다.
- 배포 스크립트(`.github/scripts/deploy-remote.sh`)가 환경 변수 확인, 헬스체크, 실패 시 이전 컨테이너로 되돌리기를 이미 한다.
- GitHub Actions는 OIDC로 배포 역할을 잠깐 빌린다. AWS 액세스 키와 SSH 키를 저장하지 않는다.

## 제약

- 지금 방식은 이전 컨테이너를 멈춘 뒤 새 컨테이너를 띄운다. 새 서버가 뜰 때까지 요청이 실패할 수 있다.
- CodeDeploy로 바꾸기 전에 다음을 준비한다.
  - 운영 DB를 EC2 밖으로 옮긴다. 지금은 API 서버와 같은 EC2 안에 있어(ADR 0029) 서버만 늘릴 수 없다.
  - 요청을 여러 서버로 나누고, 배포 중인 서버를 잠시 빼 둘 로드밸런서를 둔다.
  - 각 EC2에 CodeDeploy 에이전트와 인스턴스 역할을 둔다.
  - 배포 스크립트를 `appspec.yml`의 단계로 옮기고, GitHub Actions 배포 역할에 CodeDeploy 권한을 준다.
  - 서버 메모리에 두는 값을 함께 쓰는 저장소로 옮긴다. 소셜 로그인 교환 코드와 nonce(`InMemoryOAuthExchangeCodeStore`, `InMemoryOAuthNonceStore`)는 요청이 다른 서버로 가면 찾지 못해 로그인이 실패할 수 있고, 담이 사용량(`DamiUsageLimiter`)은 서버마다 따로 세어진다.
  - 예약 작업(`@Scheduled`)이 서버마다 겹쳐 돌지 않게 한다.

## 고려

- SSM Run Command를 유지한다.
- 지금 바로 CodeDeploy로 바꾼다.
- 서버를 늘릴 때 CodeDeploy로 바꾼다.
- 서버를 늘릴 때 ECS로 바꾼다.

## 논쟁

- 한 대에서는 CodeDeploy의 헬스체크와 되돌리기가 지금 스크립트와 겹친다. 로드밸런서 없이는 배포 중 끊김도 없어지지 않는다. EC2 배포에 CodeDeploy 요금은 따로 없지만, 에이전트와 배포 설정을 더 관리해야 한다.
- 서버가 여러 대면 한 대씩 로드밸런서에서 빼고 배포한 뒤 다시 넣는 순서가 필요하다. 이것을 스크립트로 직접 만드는 것보다 CodeDeploy에 맡기는 편이 낫다.
- ECS는 컨테이너 실행과 교체까지 맡길 수 있지만 서버 운영 구조를 함께 바꿔야 한다. CodeDeploy는 지금의 EC2와 Docker 구성을 그대로 두고 배포 방식만 바꿀 수 있다.
