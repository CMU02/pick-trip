const ZWJ = 0x200d;

const isRegional = (code: number) => code >= 0x1f1e6 && code <= 0x1f1ff;

// 앞 글자에 붙어 한 글자로 보이는 것(결합 기호, 풀어 쓴 한글의 가운뎃소리·끝소리, 이모지 모양·살색·꼬리표)
const joinsBefore = (code: number) =>
  code === ZWJ ||
  (code >= 0x300 && code <= 0x36f) ||
  (code >= 0x1160 && code <= 0x11ff) ||
  (code >= 0x20d0 && code <= 0x20ff) ||
  (code >= 0xfe00 && code <= 0xfe0f) ||
  (code >= 0x1f3fb && code <= 0x1f3ff) ||
  (code >= 0xe0020 && code <= 0xe007f);

// 서버의 길이 제한(UTF-16 단위)에 맞춰 자르되, 이모지처럼 여러 단위가 모인 글자를 반으로 쪼개지 않는다.
// Hermes에는 Intl.Segmenter가 없어 글자 경계를 직접 본다.
export function clipText(text: string, max: number): string {
  if (text.length <= max) return text;
  const points = [...text];
  const codes = points.map((point) => point.codePointAt(0) ?? 0);
  let count = 0;
  let length = 0;
  while (length + points[count].length <= max) {
    length += points[count].length;
    count += 1;
  }
  const splits = (at: number) => {
    if (at <= 0) return false;
    if (joinsBefore(codes[at]) || codes[at - 1] === ZWJ) return true;
    if (!isRegional(codes[at])) return false;
    // 국기는 두 글자씩 짝이다. 앞에 이어진 수가 홀수면 짝의 가운데다.
    let before = 0;
    while (isRegional(codes[at - 1 - before])) before += 1;
    return before % 2 === 1;
  };
  let end = count;
  while (splits(end)) end -= 1;
  // 글 전체가 한 글자처럼 이어져 있으면 다 지우지 않고 상한만 지킨다.
  return points.slice(0, end || count).join('');
}
