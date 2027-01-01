// 입력창의 보내기. 보내기 전에 동의를 물을 수 있어, 정말 보낸 뒤에만 비운다. 거절하면 적던 글이 남는다.
export async function sendThenClear(
  text: string,
  onSend: (text: string) => Promise<boolean>,
  clear: () => void,
): Promise<void> {
  try {
    if (await onSend(text.trim())) clear();
  } catch (error) {
    console.warn('[dami] 전송 실패', error);
  }
}

export const clearIfSame = (sent: string) => (current: string) => (current === sent ? '' : current);
