import { useEffect, useMemo } from 'react';
import type { DamiMissing } from '../types/dami';
import { type useDamiChat, withCurrentMissing } from './useDamiChat';

type Chat = ReturnType<typeof useDamiChat>;

// 모자란 것을 묻는 말풍선을 지금 상태로 다시 그린 대화. 다 채워졌으면 대화에서도 지운다.
export function useCurrentMissing(chat: Chat, missing: DamiMissing[]): Chat {
  const missingKey = missing.join();
  // biome-ignore lint/correctness/useExhaustiveDependencies: missing은 매 렌더 새 배열이라 내용이 바뀔 때만 다시 만든다
  const messages = useMemo(
    () => withCurrentMissing(chat.messages, missing, chat.lastReply),
    [chat.messages, missingKey, chat.lastReply],
  );
  const missingFilled = !missingKey && messages !== chat.messages;
  const { forgetMissing } = chat;
  useEffect(() => {
    if (missingFilled) forgetMissing();
  });
  return { ...chat, messages };
}
