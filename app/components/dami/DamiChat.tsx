import { useRef, useState } from 'react';
import { ScrollView, type ScrollViewInstance, Text, View } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import { FONT } from '../../constants/typography';
import { useAppState } from '../../contexts/AppStateContext';
import {
  activeSurfaceReply,
  type DamiChatMessage,
  lastRetryBubble,
  latestChange,
  retryTextOf,
  toSurfaceValues,
  type useDamiChat,
} from '../../hooks/useDamiChat';
import { useDamiPlaceActions } from '../../hooks/useDamiPlaceActions';
import type { DamiAction, DamiReply } from '../../types/dami';
import { latestMessageScrollY } from '../../utils/damiChatScroll';
import { toDateString } from '../../utils/tripDate';
import { DamiReplySkeleton } from './a2ui/DamiReplySkeleton';
import { DamiSurfaceView } from './a2ui/DamiSurfaceView';
import {
  companionTapAction,
  placeCardPlaces,
  replyLayout,
  surfaceDateAction,
  surfaceValues,
} from './a2ui/surfaceRules';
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
  // 유리 화면에서 본문 위에 떠 있는 앱 바 높이(상태 표시줄 포함). 로그와 안내 문구를 그 아래에서 시작한다.
  topInset?: number;
  // 유리 화면에서 떠 있는 입력창·탭 바가 가리는 높이. 주면 로그 아래쪽 여백을 이 값으로 바꾼다.
  bottomInset?: number;
  // 지도 위 패널처럼 좁은 자리에 넣을 때. 새 답이 패널보다 길어도 끝이 아니라 답의 첫 줄부터 보여 준다.
  compact?: boolean;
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

type DamiReplyMessage = Extract<DamiChatMessage, { role: 'dami' }>;

// 이 화면이 열릴 때 이미 있던 surface id. 이 답들의 부품은 다시 등장시키지 않는다.
const surfaceIdsOf = (messages: DamiChatMessage[]) =>
  new Set(
    messages.flatMap((m) =>
      m.role === 'dami' && m.reply.surface ? [m.reply.surface.surfaceId] : [],
    ),
  );

// 말풍선을 알아보는 값. 담이 답은 변경 카드가 붙으면 말풍선 객체가 새로 만들어져서 그대로인 reply로 본다.
// 순서 번호는 '다시 보내기'가 실패 말풍선을 지우면 다른 말풍선이 같은 번호를 쓰게 되어 쓰지 않는다.
const messageKey = (message: DamiChatMessage): object =>
  message.role === 'dami' ? message.reply : message;

// 장소 블록은 목록과 버튼 줄을 나란히 돌려준다. 말풍선 안에서는 말풍선 간격이 둘을 띄우므로
// 부품 자리에서도 같은 간격을 준다.
const PlaceCardSlot = styled(View)`
  gap: 12px;
`;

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
  compact = false,
}: DamiChatProps) {
  const app = useAppState();
  const { ctx, notice, toggleCard, addAll, makePlan } = useDamiPlaceActions(chat);
  const scrollRef = useRef<ScrollViewInstance>(null);
  // 탭을 오가며 다시 마운트돼도 지난 부품이 다시 등장하지 않게, 마운트 때 있던 surface를 기억한다.
  // 렌더 중에 ref를 읽고 쓰지 않도록 lazy 초기값으로 한 번만 계산한다.
  const [mountedSurfaceIds] = useState(() => surfaceIdsOf(chat.messages));
  const retryBubble = lastRetryBubble(chat.messages);
  const latestChangeReply = latestChange(chat.messages)?.reply;
  const activeReply = activeSurfaceReply(chat.messages);
  const liveValues = toSurfaceValues(app);
  const today = toDateString(new Date());

  // compact에서 마지막 말풍선의 첫 줄로 맞추는 데 쓰는 실제 위치·높이.
  const messageYs = useRef(new WeakMap<object, number>());
  const contentHeight = useRef(0);
  const viewHeight = useRef(0);
  const lastMessage = chat.messages[chat.messages.length - 1];
  const lastKey = lastMessage && messageKey(lastMessage);
  // 사용자가 직접 스크롤하면 그 말풍선이 마지막인 동안에는 다시 맞추지 않는다(부품을 누르다 튀지 않게).
  const draggedKey = useRef<object | undefined>(undefined);
  // 패널을 펼칠 때는 처음부터 제자리에 놓고, 그 뒤 새 말풍선부터 부드럽게 옮긴다.
  const placed = useRef(false);
  const scrollToLatest = (animated: boolean) => {
    if (!compact) {
      scrollRef.current?.scrollToEnd({ animated });
      return;
    }
    if (!lastKey || draggedKey.current === lastKey) return;
    const messageY = messageYs.current.get(lastKey);
    if (messageY === undefined || !contentHeight.current || !viewHeight.current) return;
    scrollRef.current?.scrollTo({
      y: latestMessageScrollY({
        messageY,
        contentHeight: contentHeight.current,
        viewHeight: viewHeight.current,
        toEnd: chat.awaitingReply,
      }),
      animated: animated && placed.current,
    });
    placed.current = true;
  };

  const send = (text: string) => {
    chat.send(text).catch((error) => console.warn('[dami] 전송 실패', error));
  };

  const applyParts = (reply: DamiReply, action: DamiAction) => {
    chat.applyParts(reply, [action]).catch((error) => console.warn('[dami] 부품 적용 실패', error));
  };

  const renderSurface = (message: DamiReplyMessage, showBlockPlanButton: boolean) => {
    const { reply } = message;
    const { surface } = reply;
    if (!surface) return null;
    const active = activeReply === reply;
    const values = surfaceValues({
      active,
      live: liveValues,
      frozen: message.frozen,
      initial: surface.trip,
    });
    return (
      <DamiSurfaceView
        key={surface.surfaceId}
        surface={surface}
        active={active}
        pending={chat.pending}
        animate={!mountedSurfaceIds.has(surface.surfaceId)}
        values={values}
        ctx={ctx}
        today={today}
        renderPlaceCard={(part, disabled) => (
          <PlaceCardSlot>
            <DamiPlaceBlock
              places={placeCardPlaces(surface, part)}
              ctx={ctx}
              disabled={disabled}
              dimmedByParent={!active}
              showPlanButton={showBlockPlanButton}
              onToggle={toggleCard}
              onAddAll={addAll}
              onPlan={() => makePlan(onPlan)}
              onPressDetail={onPressDetail}
            />
          </PlaceCardSlot>
        )}
        onApplyDate={(startDate, nights) => applyParts(reply, surfaceDateAction(startDate, nights))}
        onTapCompanion={(companion) => {
          const action = companionTapAction(values.companion, companion);
          if (action) applyParts(reply, action);
        }}
        onAdd={toggleCard}
        onAsk={send}
        onPlan={() => makePlan(onPlan)}
        onPressDetail={onPressDetail}
      />
    );
  };

  // 말풍선 아래 순서: 고정 장소 블록 → 여행 부품 → 변경 카드 → 제안 칩.
  const renderReply = (message: DamiReplyMessage) => {
    const { reply, changes } = message;
    const layout = replyLayout(reply);
    return (
      <DamiBubble mood={reply.mood} text={reply.text}>
        <DamiPlaceBlock
          places={layout.fixedPlaces}
          ctx={ctx}
          disabled={chat.pending}
          showPlanButton={layout.showFixedPlanButton}
          onToggle={toggleCard}
          onAddAll={addAll}
          onPlan={() => makePlan(onPlan)}
          onPressDetail={onPressDetail}
        />
        {renderSurface(message, layout.showBlockPlanButton)}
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
        {layout.showSuggestions && reply === chat.lastReply && reply.suggestions.length > 0 && (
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
  };

  const renderMessage = (message: DamiChatMessage) => {
    switch (message.role) {
      case 'user':
        return (
          <UserBubble>
            <UserText>{message.text}</UserText>
          </UserBubble>
        );
      case 'dami':
        return renderReply(message);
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
                      // 실패 말풍선이 지워지면 전에 스크롤한 질문이 다시 마지막이 된다. 기다리는 표시로 내려가게 푼다.
                      draggedKey.current = undefined;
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
          paddingTop: 14 + topInset,
          paddingBottom: bottomInset ?? (compact ? 14 : 32),
        }}
        onContentSizeChange={(_width, height) => {
          contentHeight.current = height;
          scrollToLatest(true);
        }}
        onScrollBeginDrag={() => {
          draggedKey.current = lastKey;
        }}
        // 키보드가 올라와 로그 높이가 줄어도 마지막 말풍선이 보이게 한다.
        onLayout={(event) => {
          viewHeight.current = event.nativeEvent.layout.height;
          scrollToLatest(false);
        }}
        keyboardShouldPersistTaps="handled"
      >
        {chat.messages.map((message, index) => (
          <View
            // biome-ignore lint/suspicious/noArrayIndexKey: 말풍선에 id가 없고 상태 없는 표시용이라 순서 키로 충분하다
            key={index}
            onLayout={(event) => {
              const key = messageKey(message);
              messageYs.current.set(key, event.nativeEvent.layout.y);
              if (compact && key === lastKey) scrollToLatest(true);
            }}
          >
            {renderMessage(message)}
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
          <NoticeText>{notice}</NoticeText>
        </Notice>
      )}
    </View>
  );
}
