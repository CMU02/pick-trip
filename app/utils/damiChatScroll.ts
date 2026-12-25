// 마지막 말풍선 위에 남겨 두는 여백
const TOP_GAP = 14;

interface LatestMessageScrollInput {
  // 스크롤 내용 안에서 마지막 말풍선의 위쪽 위치
  messageY: number;
  contentHeight: number;
  viewHeight: number;
  // 답을 기다리는 중이면 끝에 있는 '답변 쓰는 중' 표시가 보이게 한다. 질문이 길면 첫 줄 기준으로는 가려진다.
  toEnd?: boolean;
}

// 좁은 패널에서 마지막 말풍선의 첫 줄이 위에 오는 스크롤 위치. 내용 끝보다 더 내리지 않는다
// (iOS는 끝을 넘겨도 막지 않아 빈 자리가 보인다).
export function latestMessageScrollY({
  messageY,
  contentHeight,
  viewHeight,
  toEnd = false,
}: LatestMessageScrollInput): number {
  const end = Math.max(0, contentHeight - viewHeight);
  if (toEnd) return end;
  return Math.min(end, Math.max(0, messageY - TOP_GAP));
}
