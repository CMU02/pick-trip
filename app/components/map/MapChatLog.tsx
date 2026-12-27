import { Ionicons } from '@expo/vector-icons';
import { type ReactNode, useRef, useState } from 'react';
import { ScrollView, type ScrollViewInstance, Text, TouchableOpacity, View } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import { SCREEN_SIDE_PADDING } from '../../constants/layout';
import { FONT } from '../../constants/typography';
import type { DamiChatMessage, useDamiChat } from '../../hooks/useDamiChat';
import type { DamiPlaceActions } from '../../hooks/useDamiPlaceActions';
import { chipRowSlop } from '../../utils/chipRowSlop';
import { latestMessageScrollY } from '../../utils/damiChatScroll';
import { type AnswerPlace, mapAnswerOf } from '../../utils/mapAnswer';
import { replyLayout } from '../dami/a2ui/surfaceRules';
import { DamiMessage } from '../dami/DamiMessage';
import { SuggestionButton, SuggestionLabel, SuggestionRow } from '../dami/damiButtons';
import { cardActionState, replyHeadline } from '../dami/damiCardRules';
import { Appear, EntranceScope, useEntranceStage } from '../dami/Entrance';
import { cardWithNext, messageToken, TYPING_TOKEN } from '../dami/entranceRules';
import { PlaceNumber } from '../dami/PlaceNumber';
import {
  hasExtras,
  isRegionChoice,
  replyButtons,
  replyDisplays,
  withoutUndoTwice,
} from './conversationRules';
import { MapAddButton } from './MapAddButton';
import { MapAnswerButtons } from './MapAnswerButtons';
import { DamiSpeech, DamiTyping, UserSpeech } from './MapBubbles';
import { MapPlaceThumb } from './MapPlaceThumb';

interface MapChatLogProps {
  chat: ReturnType<typeof useDamiChat>;
  placeActions: DamiPlaceActions;
  // 처음 열 때 맨 위에 둘 말풍선(긴 답의 '더 보기'). 없으면 마지막 말풍선이다.
  startAt?: DamiChatMessage | null;
  // 장소를 누르면 지도로 돌아가 간단 정보를 연다. 상세는 거기의 '자세히 보기'로만 간다.
  onPeek: (contentId: string) => void;
  onSend: (text: string) => void;
  onPlan: () => void;
  onPreviewPlan: () => void;
  onBrowse: () => void;
  onOpenBasket: () => void;
  onPicked?: (text: string) => void;
  onPickDate?: () => void;
  onLogin?: () => void;
}

const GAP = 10;
const MAX_PHOTOS = 4;

// 줄이 한 줄씩 나타나도록 테두리와 바탕은 뒤에 따로 깐다. 안쪽 여백 1px이 테두리 자리다.
const PlaceList = styled(View)`
  padding: 1px;
`;

const ListFrame = styled(Appear)`
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  border-width: 1px;
  border-color: ${COLORS.line};
  border-radius: 18px;
  background-color: ${COLORS.white};
`;

const PlaceRow = styled(View)<{ $first: boolean }>`
  flex-direction: row;
  align-items: center;
  gap: 12px;
  padding: 9px 10px;
  border-top-width: ${({ $first }) => ($first ? 0 : 1)}px;
  border-top-color: ${COLORS.line};
`;

const PlaceMain = styled(TouchableOpacity)`
  flex: 1;
  flex-direction: row;
  align-items: center;
  gap: 12px;
`;

const PlaceInfo = styled(View)`
  flex: 1;
`;

const PlaceName = styled(Text)`
  font-family: ${FONT.semibold};
  font-size: 15px;
  line-height: 20px;
  color: ${COLORS.ink900};
`;

const PlaceReason = styled(Text)`
  font-family: ${FONT.regular};
  font-size: 12.5px;
  line-height: 18px;
  color: ${COLORS.ink700};
`;

// 폭은 바깥 전체의 88%로 잡히므로, 좁은 화면에서는 왼쪽 여백만큼 줄어들게 가로줄 안에 둔다.
const PastRow = styled(View)`
  flex-direction: row;
`;

const PastPill = styled(TouchableOpacity)`
  flex-shrink: 1;
  max-width: 88%;
  margin-left: 42px;
  min-height: 46px;
  padding: 5px 12px 5px 8px;
  border-radius: 16px;
  border-width: 1px;
  border-color: ${COLORS.line};
  background-color: ${COLORS.white};
  flex-direction: row;
  align-items: center;
  gap: 10px;
`;

const PastPhotos = styled(View)`
  flex-direction: row;
`;

const PastPhoto = styled(View)<{ $first: boolean }>`
  margin-left: ${({ $first }) => ($first ? 0 : -8)}px;
  border-width: 2px;
  border-color: ${COLORS.white};
  border-radius: 10px;
`;

const PastLabel = styled(Text)`
  flex-shrink: 1;
  font-family: ${FONT.medium};
  font-size: 13px;
  line-height: 18px;
  color: ${COLORS.ink700};
`;

interface PlacesProps {
  places: AnswerPlace[];
  placeActions: DamiPlaceActions;
  // 뒤에 새로 물어본 지난 답. 담기는 막고 장소 정보만 열어 둔다.
  past: boolean;
  pending: boolean;
  // 장소를 누르면 지도로 돌아가 간단 정보를 연다. 상세는 거기의 '자세히 보기'로만 간다.
  onPeek: (contentId: string) => void;
}

function LogPlaces({ places, placeActions, past, pending, onPeek }: PlacesProps) {
  const { ctx, toggleCard } = placeActions;
  const canAdd = !isRegionChoice(places, ctx);
  return (
    <PlaceList>
      <ListFrame name="places" withNext />
      {places.map(({ content, reason, number }, index) => {
        const { showAdd, added } = cardActionState(content, ctx);
        return (
          <Appear
            key={content.id}
            name={`place-${content.id}`}
            withNext={cardWithNext(index, places.length)}
          >
            <PlaceRow $first={index === 0}>
              <PlaceMain
                onPress={() => onPeek(content.id)}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel={[number && `${number}번`, content.name, reason]
                  .filter(Boolean)
                  .join(', ')}
                accessibilityHint="지도에서 간단 정보를 보여요"
              >
                <View>
                  <MapPlaceThumb content={content} size={52} radius={12} />
                  {number ? <PlaceNumber number={number} /> : null}
                </View>
                <PlaceInfo>
                  <PlaceName numberOfLines={1}>{content.name}</PlaceName>
                  {reason ? <PlaceReason numberOfLines={2}>{reason}</PlaceReason> : null}
                </PlaceInfo>
              </PlaceMain>
              {showAdd && canAdd && (
                <MapAddButton
                  name={content.name}
                  added={added}
                  disabled={past || pending}
                  onPress={() => toggleCard(content)}
                />
              )}
            </PlaceRow>
          </Appear>
        );
      })}
    </PlaceList>
  );
}

// 지난 답의 장소는 한 줄로 줄여 두고, 누르면 그 자리에서 펼친다.
function PastPlaces(props: PlacesProps) {
  const { places } = props;
  const [open, setOpen] = useState(false);
  const [first] = places;
  const label =
    places.length > 1 ? `${first.content.name} 외 ${places.length - 1}곳` : first.content.name;
  return (
    <>
      <PastRow>
        <PastPill
          onPress={() => setOpen((value) => !value)}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityState={{ expanded: open }}
        >
          <PastPhotos>
            {places.slice(0, MAX_PHOTOS).map(({ content }, index) => (
              <PastPhoto key={content.id} $first={index === 0}>
                <MapPlaceThumb content={content} size={28} radius={8} />
              </PastPhoto>
            ))}
          </PastPhotos>
          <PastLabel numberOfLines={1}>{label}</PastLabel>
          <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color={COLORS.ink700} />
        </PastPill>
      </PastRow>
      {open && <LogPlaces {...props} />}
    </>
  );
}

interface LogSuggestionsProps {
  suggestions: string[];
  disabled: boolean;
  onSend: (text: string) => void;
}

function LogSuggestions({ suggestions, disabled, onSend }: LogSuggestionsProps) {
  const [rowHeight, setRowHeight] = useState(0);
  const slop = chipRowSlop(rowHeight);
  return (
    <SuggestionRow
      accessibilityLabel="이렇게 말해 보세요"
      onLayout={(event) => setRowHeight(event.nativeEvent.layout.height)}
    >
      {suggestions.map((suggestion) => (
        <SuggestionButton
          key={suggestion}
          disabled={disabled}
          onPress={() => onSend(suggestion)}
          activeOpacity={0.7}
          hitSlop={{ top: slop, bottom: slop }}
          // 큰 글자나 좁은 화면에서 글이 잘리지 않고 칩이 늘어나게 한다.
          style={{ height: 'auto', minHeight: 32, paddingVertical: 6 }}
          accessibilityRole="button"
          accessibilityState={{ disabled }}
        >
          <SuggestionLabel>{suggestion}</SuggestionLabel>
        </SuggestionButton>
      ))}
    </SuggestionRow>
  );
}

// 대화 전체 보기의 본문. 입력창과 바탕은 화면이 그린다.
export function MapChatLog({
  chat,
  placeActions,
  startAt = null,
  onPeek,
  onSend,
  onPlan,
  onPreviewPlan,
  onBrowse,
  onOpenBasket,
  onPicked,
  onPickDate,
  onLogin,
}: MapChatLogProps) {
  const { messages, pending } = chat;
  const { ctx, addAll, makePlan } = placeActions;
  const displays = replyDisplays(messages);
  const lastQuestion = messages.findLastIndex((message) => message.role === 'user');
  const stage = useEntranceStage(messages, chat.awaitingReply ? messages.length : -1);

  const scrollRef = useRef<ScrollViewInstance>(null);
  const [startCount] = useState(messages.length);
  const startIndex = startAt ? messages.indexOf(startAt) : -1;
  // 새 말이 붙기 전까지는 '더 보기'를 누른 답을, 그 뒤로는 마지막 말풍선을 위에 둔다.
  const target =
    startIndex >= 0 && messages.length === startCount ? startIndex : messages.length - 1;
  const tops = useRef(new Map<number, number>());
  const contentHeight = useRef(0);
  const viewHeight = useRef(0);
  // 사용자가 직접 넘기면 새 말이 붙을 때까지 다시 맞추지 않는다.
  const draggedAt = useRef<number | null>(null);
  const placed = useRef(false);
  const align = () => {
    const messageY = tops.current.get(target);
    if (draggedAt.current === messages.length || messageY === undefined) return;
    if (!contentHeight.current || !viewHeight.current) return;
    scrollRef.current?.scrollTo({
      y: latestMessageScrollY({
        messageY,
        contentHeight: contentHeight.current,
        viewHeight: viewHeight.current,
        toEnd: chat.awaitingReply,
      }),
      animated: placed.current,
    });
    placed.current = true;
  };

  const renderMessage = (message: DamiChatMessage, index: number): ReactNode => {
    if (message.role === 'user') return <UserSpeech text={message.text} flat />;
    const display = displays.get(message);
    if (!display?.bubble && !display?.extras) return null;
    const isReply = message.role === 'dami';
    const past = index < lastQuestion;
    const { text, mood } = isReply ? replyHeadline(message) : message;
    const answer = isReply && display.extras ? mapAnswerOf(message.reply) : null;
    const cards = answer?.cards ?? [];
    const buttons = isReply && !past ? replyButtons(message, cards, messages, ctx) : [];
    const shown = withoutUndoTwice(message, buttons);
    const places = { places: cards, placeActions, past, pending, onPeek };
    const suggestions =
      isReply &&
      !past &&
      message.reply === chat.lastReply &&
      replyLayout(message.reply).showSuggestions
        ? message.reply.suggestions
        : [];
    return (
      <>
        {display.bubble && <DamiSpeech mood={mood} text={text} flat />}
        {cards.length > 0 && (past ? <PastPlaces {...places} /> : <LogPlaces {...places} />)}
        <MapAnswerButtons
          buttons={buttons}
          disabled={pending}
          floating={false}
          onAddAll={() => addAll(cards.map((card) => card.content))}
          onPlan={() => makePlan(onPreviewPlan)}
          onUndo={() => {
            if (!isReply) return;
            chat.undo(message.reply).catch((error) => console.warn('[dami] 되돌리기 실패', error));
          }}
          onSend={onSend}
        />
        {display.extras && hasExtras(shown, messages, { floating: false }) && (
          <DamiMessage
            chat={chat}
            message={shown}
            placeActions={placeActions}
            attachmentsOnly
            quickActions
            placeNumbers={
              new Map(
                (answer?.compared ?? []).flatMap(({ content, number }) =>
                  number === null ? [] : [[content.id, number] as const],
                ),
              )
            }
            onRetry={() => {
              draggedAt.current = null;
            }}
            onPlan={onPlan}
            onPreviewPlan={onPreviewPlan}
            onExplore={onBrowse}
            onPressDetail={onPeek}
            detailHint="지도에서 간단 정보를 보여요"
            onOpenBasket={onOpenBasket}
            onSend={onSend}
            onPicked={onPicked}
            onPickDate={onPickDate}
            onLogin={onLogin}
          />
        )}
        {suggestions.length > 0 && (
          <Appear name="suggestions">
            <LogSuggestions suggestions={suggestions} disabled={pending} onSend={onSend} />
          </Appear>
        )}
      </>
    );
  };

  return (
    <ScrollView
      ref={scrollRef}
      style={{ flex: 1 }}
      accessibilityLabel="담이와 나눈 대화"
      contentContainerStyle={{
        gap: GAP,
        paddingHorizontal: SCREEN_SIDE_PADDING,
        paddingTop: 12,
        paddingBottom: 14,
      }}
      keyboardShouldPersistTaps="handled"
      onContentSizeChange={(_width, height) => {
        contentHeight.current = height;
        align();
      }}
      onLayout={(event) => {
        viewHeight.current = event.nativeEvent.layout.height;
        align();
      }}
      onScrollBeginDrag={() => {
        draggedAt.current = messages.length;
      }}
    >
      {messages.map((message, index) => {
        const body = renderMessage(message, index);
        if (!body) return null;
        return (
          <View
            // biome-ignore lint/suspicious/noArrayIndexKey: 말풍선에 id가 없고 순서가 바뀌지 않는다
            key={index}
            style={{ gap: GAP }}
            onLayout={(event) => {
              tops.current.set(index, event.nativeEvent.layout.y);
              if (index === target) align();
            }}
          >
            <EntranceScope
              stage={stage}
              // 지난 답은 펼쳐도 움직이지 않는다.
              token={index < lastQuestion ? null : messageToken(message, index)}
              index={index}
            >
              {body}
            </EntranceScope>
          </View>
        );
      })}
      {chat.awaitingReply && (
        <EntranceScope stage={stage} token={TYPING_TOKEN}>
          <DamiTyping flat />
        </EntranceScope>
      )}
    </ScrollView>
  );
}
