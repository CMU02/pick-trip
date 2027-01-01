import type { ReactNode } from 'react';
import { View } from 'react-native';
import Animated, { Easing, LinearTransition } from 'react-native-reanimated';
import styled from 'styled-components';
import { SCREEN_SIDE_PADDING } from '../../constants/layout';
import type { DamiChatMessage, useDamiChat } from '../../hooks/useDamiChat';
import type { DamiPlaceActions } from '../../hooks/useDamiPlaceActions';
import type { DamiCondition } from '../../types/dami';
import { withRo } from '../../utils/josa';
import type { LatestExchange, MapAnswer } from '../../utils/mapAnswer';
import { canReportReply } from '../../utils/reportContent';
import { DamiMessage } from '../dami/DamiMessage';
import { replyHeadline } from '../dami/damiCardRules';
import { Appear, EntranceScope, useEntranceStage } from '../dami/Entrance';
import { ENTRANCE_MS, messageToken, TYPING_TOKEN } from '../dami/entranceRules';
import { ReportFlagButton } from '../dami/ReportFlagButton';
import { cardStepOf } from '../dami/stepButtons';
import {
  hasExtras,
  movingRegionName,
  replyButtons,
  replyDisplays,
  withoutUndoTwice,
} from './conversationRules';
import { MapAnswerButtons } from './MapAnswerButtons';
import { ChatControls, DamiSpeech, DamiTyping, SkeletonCards, UserSpeech } from './MapBubbles';
import { MapConditionChips } from './MapConditionChips';
import { MapPlaceCarousel } from './MapPlaceCarousel';
import { PassThroughScroll } from './PassThroughScroll';

interface MapConversationProps {
  chat: ReturnType<typeof useDamiChat>;
  exchange: LatestExchange;
  // 이 질문의 답이 추천한 곳. 최근 답에 장소가 없으면 null.
  answer: MapAnswer | null;
  placeActions: DamiPlaceActions;
  // 접거나 간단 정보에 자리를 내줘 숨긴 동안에는 false
  visible: boolean;
  selectedId: string | null;
  // 조건을 고치는 카드. 주면 장소 카드와 버튼 자리에 대신 띄운다. 날짜는 카드가 스스로 물으므로
  // (editingCondition이 TRIP_DATE) 말풍선도 비켜 준다.
  editor?: ReactNode;
  editingCondition?: DamiCondition | null;
  onPressCondition: (condition: DamiCondition) => void;
  onSelect: (contentId: string, source: 'swipe') => void;
  // 장소의 사진이나 이름을 눌렀을 때(추천 카드, 비교 부품)
  onPeek: (contentId: string) => void;
  onExpand: () => void;
  // 긴 답의 '더 보기'. 대화 전체 보기를 이 말풍선부터 연다.
  onMore: (message: DamiChatMessage) => void;
  onFold: () => void;
  onSend: (text: string) => void;
  onPlan: () => void;
  onPreviewPlan: () => void;
  onBrowse: () => void;
  onOpenBasket: () => void;
  onPicked: (text: string) => void;
  onDateDraft?: (startDate: string | null) => void;
  onPickDate?: () => void;
  onLogin?: () => void;
}

// 번호 카드가 화면 양 끝까지 넘겨지도록 바깥의 옆 여백을 지우고, 나머지는 Inset으로 다시 띄운다.
const Bleed = styled(Animated.View)`
  flex-shrink: 1;
  margin: 0 -${SCREEN_SIDE_PADDING}px;
`;

// 대화는 아래에 붙어 있어 답이 오면 늘어난 만큼 위로 밀린다. 한 번에 튀지 않고 미끄러져 올라가게 한다.
// 동작 줄이기를 켜면 바로 옮겨진다.
const SLIDE_UP = LinearTransition.duration(ENTRANCE_MS).easing(Easing.out(Easing.cubic));

const Inset = styled(View)`
  padding: 0 ${SCREEN_SIDE_PADDING}px;
  gap: 10px;
`;

const Group = styled(View)`
  gap: 10px;
`;

const HIDDEN = { display: 'none' } as const;

// 지도 위 최근 대화. 질문·답·카드·버튼을 하나씩 띄우고 사이의 빈 곳은 지도가 받는다.
// 지난 대화는 '대화 전체 보기'에서 본다. 옆 여백이 있는 자리에 놓는다.
export function MapConversation({
  chat,
  exchange,
  answer,
  placeActions,
  visible,
  selectedId,
  editor,
  editingCondition = null,
  onPressCondition,
  onSelect,
  onPeek,
  onExpand,
  onMore,
  onFold,
  onSend,
  onPlan,
  onPreviewPlan,
  onBrowse,
  onOpenBasket,
  onPicked,
  onDateDraft,
  onPickDate,
  onLogin,
}: MapConversationProps) {
  const { ctx, toggleCard, addAll, decide, swap, makePlan } = placeActions;
  const { messages, pending } = chat;
  const displays = replyDisplays(exchange.replies);
  const cards = answer?.cards ?? [];
  const numbers = new Map(
    [...cards, ...(answer?.compared ?? [])].flatMap(({ content, number }) =>
      number === null ? [] : [[content.id, number] as const],
    ),
  );
  const editing = editor !== undefined && editor !== null;
  const editingDate = editing && editingCondition === 'TRIP_DATE';
  const moving = movingRegionName(exchange.replies.at(-1), chat, ctx);
  // 지역을 옮길지 묻는 동안에는 이미 온 답이 '옮길 준비' 줄 뒤에 숨어 있다.
  const typingAt = chat.awaitingReply
    ? messages.length
    : moving === null
      ? -1
      : messages.length - 1;
  const stage = useEntranceStage(messages, typingAt);
  const questionIndex = messages.findLastIndex((message) => message.role === 'user');

  const renderReply = (message: LatestExchange['replies'][number]) => {
    const display = displays.get(message);
    if (!display) return null;
    const index = messages.indexOf(message);
    const isReply = message.role === 'dami';
    const { text, mood } = isReply ? replyHeadline(message) : message;
    const replyCards = isReply && message.reply === answer?.reply && display.cards ? cards : [];
    const buttons =
      isReply && display.cards ? replyButtons(message, replyCards, messages, ctx) : [];
    const shown = withoutUndoTwice(message, buttons);
    const extras = display.extras && hasExtras(shown, messages, { floating: true });
    const chips = isReply ? chat.conditionChipsOf(message) : [];
    const bubble = display.bubble && !editingDate && (isReply || !editing);
    if (!bubble && !replyCards.length && !buttons.length && !extras) return null;

    return (
      // 말풍선은 지워지지 않고 뒤에 붙기만 해서 순서가 이름이 된다.
      <EntranceScope key={index} stage={stage} token={messageToken(message, index)} index={index}>
        <Group pointerEvents="box-none">
          {bubble && (
            <Inset pointerEvents="box-none">
              <DamiSpeech
                mood={mood}
                text={text}
                onMore={() => onMore(message)}
                flag={
                  isReply &&
                  canReportReply(message, text) && (
                    <ReportFlagButton
                      floating
                      reported={message.reported === true}
                      onPress={() => chat.report(message)}
                    />
                  )
                }
              >
                {chips.length > 0 && (
                  <Appear name="chips">
                    <MapConditionChips
                      chips={chips}
                      editing={editingCondition}
                      disabled={pending}
                      onPress={onPressCondition}
                    />
                  </Appear>
                )}
              </DamiSpeech>
            </Inset>
          )}
          {(replyCards.length > 0 || buttons.length > 0 || extras) && (
            // 조건을 고치는 동안에도 지우지 않는다 — 달력에서 고르던 날짜 같은 부품 상태가 사라진다.
            <Group style={editing && HIDDEN} pointerEvents="box-none">
              {isReply && replyCards.length > 0 && (
                <MapPlaceCarousel
                  cards={replyCards}
                  ctx={ctx}
                  step={cardStepOf(message.reply, messages, ctx).step}
                  disabled={pending}
                  visible={visible && !editing}
                  selectedId={selectedId}
                  onSelect={onSelect}
                  onToggle={toggleCard}
                  onSwap={swap}
                  onPeek={onPeek}
                />
              )}
              {(buttons.length > 0 || extras) && (
                <Inset pointerEvents="box-none">
                  <MapAnswerButtons
                    buttons={buttons}
                    disabled={pending}
                    floating
                    onAddAll={() => addAll(replyCards.map((card) => card.content))}
                    onDecide={() => decide(replyCards.map((card) => card.content))}
                    onPlan={() => makePlan(onPreviewPlan)}
                    onUndo={() => {
                      if (!isReply) return;
                      chat
                        .undo(message.reply)
                        .catch((error) => console.warn('[dami] 되돌리기 실패', error));
                    }}
                    onSend={onSend}
                  />
                  {extras && (
                    <DamiMessage
                      chat={chat}
                      message={shown}
                      placeActions={placeActions}
                      attachmentsOnly
                      floating
                      placeNumbers={numbers}
                      onPlan={onPlan}
                      onPreviewPlan={onPreviewPlan}
                      onExplore={onBrowse}
                      onPressDetail={onPeek}
                      detailHint="간단 정보를 보여요"
                      onOpenBasket={onOpenBasket}
                      onSend={onSend}
                      onPicked={onPicked}
                      onDateDraft={onDateDraft}
                      onPickDate={onPickDate}
                      onLogin={onLogin}
                    />
                  )}
                </Inset>
              )}
            </Group>
          )}
        </Group>
      </EntranceScope>
    );
  };

  return (
    // 달력처럼 바로 나타나는 카드는 미끄러지는 동안 입력창 위로 삐져나오므로 그 자리에서 바꾼다.
    <Bleed layout={editing ? undefined : SLIDE_UP} pointerEvents="box-none">
      <PassThroughScroll
        accessibilityLabel="담이와 대화"
        followKey={`${messages.length}-${chat.awaitingReply}-${editing}`}
      >
        {!editingDate && (
          <Inset pointerEvents="box-none">
            <EntranceScope
              stage={stage}
              token={
                questionIndex < 0 ? null : messageToken(messages[questionIndex], questionIndex)
              }
              index={questionIndex}
            >
              <UserSpeech text={exchange.question}>
                <ChatControls onExpand={onExpand} onFold={onFold} />
              </UserSpeech>
            </EntranceScope>
          </Inset>
        )}
        {moving === null && exchange.replies.map(renderReply)}
        {editing && !chat.awaitingReply && <Inset pointerEvents="box-none">{editor}</Inset>}
        {(chat.awaitingReply || moving !== null) && (
          <Inset pointerEvents="box-none">
            <EntranceScope stage={stage} token={TYPING_TOKEN}>
              <DamiTyping
                text={moving === null ? undefined : `${withRo(moving)} 옮길 준비를 하고 있어요`}
              />
              {moving === null && (
                <Appear name="skeleton">
                  <SkeletonCards />
                </Appear>
              )}
            </EntranceScope>
          </Inset>
        )}
      </PassThroughScroll>
    </Bleed>
  );
}
