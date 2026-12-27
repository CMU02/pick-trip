import { createContext, type ReactNode, useContext } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { APP_BAR_HEIGHT } from '../constants/layout';
import { useDamiChat } from '../hooks/useDamiChat';
import { useDamiTalks } from '../hooks/useDamiTalks';
import { useToast } from '../hooks/useToast';

interface DamiChatValue {
  chat: ReturnType<typeof useDamiChat>;
  talks: ReturnType<typeof useDamiTalks>;
}

const DamiChatContext = createContext<DamiChatValue | null>(null);

// 홈 탭과 대화 탭이 같은 담이 대화를 쓴다. 탭 화면보다 위에 두어, 로그아웃처럼 화면이 다시 만들어져도
// 저장이 끊기지 않는다. 화면을 옮기며 알리는 말도 있어 안내를 화면들 위에 띄운다.
export function DamiChatProvider({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const { showToast, toast } = useToast(insets.top + APP_BAR_HEIGHT + 8);
  const chat = useDamiChat();
  const talks = useDamiTalks(chat, showToast);
  return (
    <DamiChatContext.Provider value={{ chat, talks }}>
      {children}
      {toast}
    </DamiChatContext.Provider>
  );
}

export function useDamiTalk(): DamiChatValue {
  const value = useContext(DamiChatContext);
  if (!value) throw new Error('useDamiTalk must be used within DamiChatProvider');
  return value;
}
