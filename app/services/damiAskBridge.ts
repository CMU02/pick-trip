// 지도 홈(스택 화면)에서 보낸 질문을 홈 탭의 담이 대화로 넘기는 통로.
// 담이 대화 상태(useDamiChat)와 채팅 모드 전환은 홈 탭이 들고 있어서, 지도 홈이 따로
// useDamiChat을 부르면 다른 대화가 생긴다. 라우트 params에 콜백을 넣으면 직렬화 경고가
// 나므로 addPlaceBridge처럼 모듈 변수 하나로 잇는다. 홈 탭은 앱이 떠 있는 동안 내려가지 않는다.
type AskHandler = (text: string) => void;

let handler: AskHandler | null = null;

// 등록을 풀 때 쓰는 함수를 돌려준다. 다른 핸들러로 바뀐 뒤라면 그 핸들러는 건드리지 않는다.
export function setDamiAskHandler(next: AskHandler): () => void {
  handler = next;
  return () => {
    if (handler === next) handler = null;
  };
}

// 받을 화면이 없으면 false를 돌려준다.
export function askDami(text: string): boolean {
  if (!handler) return false;
  handler(text);
  return true;
}
