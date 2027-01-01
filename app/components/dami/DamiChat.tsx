import { useEffect, useRef, useState } from 'react';
import { ScrollView, type ScrollViewInstance, Text, View } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import { WORD_WRAP } from '../../constants/textWrap';
import { FONT } from '../../constants/typography';
import type { useDamiChat } from '../../hooks/useDamiChat';
import { useDamiPlaceActions } from '../../hooks/useDamiPlaceActions';
import type { TopFadeScrollProps } from '../../hooks/useTopFade';
import { DamiReplySkeleton } from './a2ui/DamiReplySkeleton';
import { DamiMessage } from './DamiMessage';
import { Appear, EntranceScope, useEntranceStage } from './Entrance';
import { messageToken, TYPING_TOKEN } from './entranceRules';

interface DamiChatProps {
  chat: ReturnType<typeof useDamiChat>;
  // 지금 바구니로 새 일정을 만든다(startNewItinerary).
  onPlan: () => void;
  onExplore: () => void;
  onPressDetail: (contentId: string) => void;
  // 변경 카드의 '바구니에서 보기'.
  onOpenBasket: () => void;
  // 유리 화면에서 본문 위에 떠 있는 앱 바 높이(상태 표시줄 포함). 로그와 안내 문구를 그 아래에서 시작한다.
  topInset?: number;
  // 유리 화면에서 떠 있는 입력창·탭 바가 가리는 높이. 주면 로그 아래쪽 여백을 이 값으로 바꾼다.
  bottomInset?: number;
  // 앱 바 뒤 흐림을 켜고 끄는 스크롤 처리(useTopFade)
  scrollProps?: TopFadeScrollProps;
}

const Log = styled(ScrollView)`
  flex: 1;
`;

const NOTICE_MS = 2200;

// 유리 화면에서 떠 있는 앱 바(z-index 10)의 흰 그라데이션 위에 놓는다. 토스트(50)보다는 아래다.
const Notice = styled(View)`
  position: absolute;
  z-index: 20;
  top: 8px;
  align-self: center;
  padding: 9px 16px;
  border-radius: 999px;
  background-color: ${COLORS.coral600};
`;

const NoticeText = styled(Text).attrs(WORD_WRAP)`
  font-family: ${FONT.medium};
  font-size: 12px;
  color: ${COLORS.white};
`;

export function DamiChat({
  chat,
  onPlan,
  onExplore,
  onPressDetail,
  onOpenBasket,
  topInset = 0,
  bottomInset,
  scrollProps,
}: DamiChatProps) {
  // 앱에 공용 토스트가 없어 채팅 위에 잠깐 띄우는 안내로 대신한다.
  const [notice, setNotice] = useState<{ text: string } | null>(null);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice]);
  const placeActions = useDamiPlaceActions(chat, (text) => setNotice({ text }));
  const send = (text: string) => {
    chat.send(text).catch((error) => console.warn('[dami] 전송 실패', error));
  };
  const scrollRef = useRef<ScrollViewInstance>(null);
  const stage = useEntranceStage(chat.messages, chat.awaitingReply ? chat.messages.length : -1);

  return (
    <View style={{ flex: 1 }}>
      <Log
        {...scrollProps}
        ref={scrollRef}
        accessibilityLabel="담이와 여행 대화"
        // 아래쪽은 입력창 위 흐려지는 띠(18px)만큼 더 띄운다.
        contentContainerStyle={{
          gap: 22,
          paddingHorizontal: 14,
          paddingTop: 14 + topInset,
          paddingBottom: bottomInset ?? 32,
        }}
        onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}
        // 키보드가 올라와 로그 높이가 줄어도 마지막 말풍선이 보이게 한다.
        onLayout={() => scrollRef.current?.scrollToEnd({ animated: false })}
        keyboardShouldPersistTaps="handled"
      >
        {chat.messages.map((message, index) => (
          <View
            // biome-ignore lint/suspicious/noArrayIndexKey: 말풍선에 id가 없고 상태 없는 표시용이라 순서 키로 충분하다
            key={index}
          >
            <EntranceScope stage={stage} token={messageToken(message, index)} index={index}>
              <DamiMessage
                chat={chat}
                message={message}
                placeActions={placeActions}
                onPlan={onPlan}
                onExplore={onExplore}
                onPressDetail={onPressDetail}
                onOpenBasket={onOpenBasket}
                onPicked={send}
              />
            </EntranceScope>
          </View>
        ))}
        {chat.awaitingReply && (
          <EntranceScope stage={stage} token={TYPING_TOKEN}>
            <Appear name="skeleton">
              <DamiReplySkeleton />
            </Appear>
          </EntranceScope>
        )}
      </Log>
      {notice && (
        <Notice
          pointerEvents="none"
          accessibilityLiveRegion="polite"
          style={topInset > 0 ? { top: 8 + topInset } : undefined}
        >
          <NoticeText>{notice.text}</NoticeText>
        </Notice>
      )}
    </View>
  );
}
