const HANGUL_FIRST = 0xac00;
const HANGUL_LAST = 0xd7a3;
const JONGSEONG_COUNT = 28;
const JONGSEONG_RIEUL = 8;

// 마지막 글자의 받침 번호. "부석사 [유네스코 세계유산]"처럼 괄호나 문장부호로 끝나면 그 앞 글자를
// 본다. 받침이 없으면 0이고, 한글이 아니면 알 수 없어 0으로 본다.
function jongseongOf(word: string): number {
  const spoken = word.replace(/[\p{P}\s]+$/u, '');
  const code = spoken.charCodeAt(spoken.length - 1);
  return code >= HANGUL_FIRST && code <= HANGUL_LAST ? (code - HANGUL_FIRST) % JONGSEONG_COUNT : 0;
}

// 앞 글자의 받침에 따라 '으로'/'로'를 고른다.
// 받침이 없거나(가기 → 가기로) ㄹ 받침이면(서울 → 서울로) '로', 그 밖의 받침이면
// (좋음 → 좋음으로) '으로'다.
// 한글이 아닌 글자로 끝나면 판단할 근거가 없으므로 짧은 쪽인 '로'를 쓴다.
export function withRo(word: string): string {
  const jongseong = jongseongOf(word);
  const needsEu = jongseong !== 0 && jongseong !== JONGSEONG_RIEUL;
  return needsEu ? `${word}으로` : `${word}로`;
}

// 앞 글자에 받침이 있으면 '을', 없으면 '를'을 붙인다. 한글이 아니면 받침을 알 수 없어 '를'을 쓴다.
export function withEulReul(word: string): string {
  return jongseongOf(word) === 0 ? `${word}를` : `${word}을`;
}

// 앞 글자에 받침이 있으면 '은', 없으면 '는'을 붙인다.
export function withEunNeun(word: string): string {
  return withEulReul(word).endsWith('을') ? `${word}은` : `${word}는`;
}

// 서버는 받침을 모를 때 "구성공원은(는)", "부석사을(를)"처럼 둘 다 적어 보낸다. 그 자리만 앞말에
// 맞는 조사로 바꾸고 나머지 문구는 그대로 둔다.
export function fillJosa(text: string): string {
  return text.replace(/은\(는\)|을\(를\)/g, (slot, offset: number) => {
    const before = text.slice(0, offset);
    const filled = slot === '은(는)' ? withEunNeun(before) : withEulReul(before);
    return filled.slice(before.length);
  });
}
