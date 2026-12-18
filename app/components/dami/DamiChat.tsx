import { useRef } from 'react';
import { ScrollView, Text, View } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import { FONT } from '../../constants/typography';
import {
  type DamiChange,
  type DamiChatMessage,
  lastRetryBubble,
  latestChange,
  retryTextOf,
  type useDamiChat,
} from '../../hooks/useDamiChat';
import { useDamiPlaceActions } from '../../hooks/useDamiPlaceActions';
import type { DamiReply } from '../../types/dami';
import { DamiBubble } from './DamiBubble';
import { DamiChangeCard } from './DamiChangeCard';
import { DamiPlaceBlock } from './DamiPlaceBlock';
import {
  ActionButton,
  ActionLabel,
  ActionRow,
  SuggestionButton,
  SuggestionLabel,
  SuggestionRow,
} from './damiButtons';

interface DamiChatProps {
  chat: ReturnType<typeof useDamiChat>;
  // 지금 바구니로 새 일정을 만든다(startNewItinerary).
  onPlan: () => void;
  onExplore: () => void;
  onPressDetail: (contentId: string) => void;
  // 변경 카드의 '바구니에서 보기'.
  onOpenBasket: () => void;
}

const Log = styled(ScrollView)`
  flex: 1;
`;

const UserBubble = styled(View)`
  align-self: flex-end;
  max-width: 80%;
  padding: 11px 16px;
  border-radius: 20px;
  border-bottom-right-radius: 6px;
  background-color: ${COLORS.black};
`;

const UserText = styled(Text)`
  font-family: ${FONT.regular};
  font-size: 15px;
  line-height: 22px;
  color: ${COLORS.white};
`;

const Notice = styled(View)`
  position: absolute;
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

export function DamiChat({ chat, onPlan, onExplore, onPressDetail, onOpenBasket }: DamiChatProps) {
  const { ctx, notice, toggleCard, addAll, makePlan } = useDamiPlaceActions(chat);
  const scrollRef = useRef<ScrollView>(null);
  const retryBubble = lastRetryBubble(chat.messages);
  const latestChangeReply = latestChange(chat.messages)?.reply;

  const send = (text: string) => {
    chat.send(text).catch((error) => console.warn('[dami] 전송 실패', error));
  };

  const renderReply = (reply: DamiReply, changes: DamiChange[]) => (
    <DamiBubble mood={reply.mood} text={reply.text}>
      <DamiPlaceBlock
        places={reply.places}
        ctx={ctx}
        disabled={chat.pending}
        showPlanButton={true}
        onToggle={toggleCard}
        onAddAll={addAll}
        onPlan={() => makePlan(onPlan)}
        onPressDetail={onPressDetail}
      />
      {changes.map((change, index) => (
        <DamiChangeCard
          // biome-ignore lint/suspicious/noArrayIndexKey: 변경 카드는 덧붙기만 하고 순서가 바뀌지 않는다
          key={index}
          change={change}
          // 되돌리기는 최신 답의 마지막 변경에서만 된다.
          isLatest={reply === latestChangeReply && index === changes.length - 1}
          pending={chat.pending}
          onOpenBasket={onOpenBasket}
          onUndo={() => {
            chat.undo(reply).catch((error) => console.warn('[dami] 되돌리기 실패', error));
          }}
        />
      ))}
      {reply === chat.lastReply && reply.suggestions.length > 0 && (
        <SuggestionRow accessibilityLabel="이렇게 말해 보세요">
          {reply.suggestions.map((suggestion) => (
            <SuggestionButton
              key={suggestion}
              disabled={chat.pending}
              onPress={() => send(suggestion)}
              activeOpacity={0.7}
              accessibilityRole="button"
            >
              <SuggestionLabel>{suggestion}</SuggestionLabel>
            </SuggestionButton>
          ))}
        </SuggestionRow>
      )}
    </DamiBubble>
  );

  const renderMessage = (message: DamiChatMessage) => {
    switch (message.role) {
      case 'user':
        return (
          <UserBubble>
            <UserText>{message.text}</UserText>
          </UserBubble>
        );
      case 'dami':
        return renderReply(message.reply, message.changes);
      case 'dami-local': {
        // 다시 보내기는 가장 최근 실패 말풍선에만 둔다.
        const canRetry = message === retryBubble && retryTextOf(message) !== undefined;
        const explore = message.actions.some((a) => a.kind === 'explore');
        return (
          <DamiBubble mood={message.mood} text={message.text}>
            {(canRetry || explore) && (
              <ActionRow>
                {canRetry && (
                  <ActionButton
                    accessibilityRole="button"
                    $primary
                    disabled={chat.pending}
                    onPress={() => {
                      chat
                        .retry(message)
                        .catch((error) => console.warn('[dami] 재전송 실패', error));
                    }}
                    activeOpacity={0.8}
                  >
                    <ActionLabel $primary>다시 보내기</ActionLabel>
                  </ActionButton>
                )}
                {explore && (
                  <ActionButton accessibilityRole="button" onPress={onExplore} activeOpacity={0.8}>
                    <ActionLabel>직접 담기(탐색)</ActionLabel>
                  </ActionButton>
                )}
              </ActionRow>
            )}
          </DamiBubble>
        );
      }
    }
  };

  return (
    <View style={{ flex: 1 }}>
      <Log
        ref={scrollRef}
        accessibilityLabel="담이와 여행 대화"
        // 아래쪽은 입력창 위 흐려지는 띠(18px)만큼 더 띄운다.
        contentContainerStyle={{
          gap: 22,
          paddingHorizontal: 14,
          paddingTop: 14,
          paddingBottom: 32,
        }}
        onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}
        // 키보드가 올라와 로그 높이가 줄어도 마지막 말풍선이 보이게 한다.
        onLayout={() => scrollRef.current?.scrollToEnd({ animated: false })}
        keyboardShouldPersistTaps="handled"
      >
        {chat.messages.map((message, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: 말풍선에 id가 없고 상태 없는 표시용이라 순서 키로 충분하다
          <View key={index}>{renderMessage(message)}</View>
        ))}
        {chat.pending && <DamiBubble mood="thinking" text={null} />}
      </Log>
      {notice && (
        <Notice pointerEvents="none" accessibilityLiveRegion="polite">
          <NoticeText>{notice}</NoticeText>
        </Notice>
      )}
    </View>
  );
}
