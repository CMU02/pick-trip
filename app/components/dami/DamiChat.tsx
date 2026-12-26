import { useEffect, useRef, useState } from 'react';
import { ScrollView, type ScrollViewInstance, Text, View } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import { FONT } from '../../constants/typography';
import type { DamiChatMessage, useDamiChat } from '../../hooks/useDamiChat';
import { useDamiPlaceActions } from '../../hooks/useDamiPlaceActions';
import { DamiReplySkeleton } from './a2ui/DamiReplySkeleton';
import { DamiMessage } from './DamiMessage';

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
}

const Log = styled(ScrollView)`
  flex: 1;
`;

// 이 화면이 열릴 때 이미 있던 surface id. 이 답들의 부품은 다시 등장시키지 않는다.
const surfaceIdsOf = (messages: DamiChatMessage[]) =>
  new Set(
    messages.flatMap((m) =>
      m.role === 'dami' && m.reply.surface ? [m.reply.surface.surfaceId] : [],
    ),
  );

const NOTICE_MS = 2200;

// 유리 화면에서 떠 있는 앱 바(z-index 10)의 흰 그라데이션 위에 놓는다. 토스트(50)보다는 아래다.
const Notice = styled(View)`
  position: absolute;
  z-index: 20;
  top: 8px;
  align-self: center;
  padding: 9px 16px;
  border-radius: 999px;
  background-color: ${COLORS.black};
`;

const NoticeText = styled(Text)`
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
}: DamiChatProps) {
  // 앱에 공용 토스트가 없어 채팅 위에 잠깐 띄우는 안내로 대신한다.
  const [notice, setNotice] = useState<{ text: string } | null>(null);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice]);
  const placeActions = useDamiPlaceActions(chat, (text) => setNotice({ text }));
  const scrollRef = useRef<ScrollViewInstance>(null);
  // 탭을 오가며 다시 마운트돼도 지난 부품이 다시 등장하지 않게, 마운트 때 있던 surface를 기억한다.
  // 렌더 중에 ref를 읽고 쓰지 않도록 lazy 초기값으로 한 번만 계산한다.
  const [mountedSurfaceIds] = useState(() => surfaceIdsOf(chat.messages));

  return (
    <View style={{ flex: 1 }}>
      <Log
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
            <DamiMessage
              chat={chat}
              message={message}
              placeActions={placeActions}
              animate={
                message.role !== 'dami' ||
                !message.reply.surface ||
                !mountedSurfaceIds.has(message.reply.surface.surfaceId)
              }
              onPlan={onPlan}
              onExplore={onExplore}
              onPressDetail={onPressDetail}
              onOpenBasket={onOpenBasket}
            />
          </View>
        ))}
        {chat.awaitingReply && <DamiReplySkeleton />}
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
