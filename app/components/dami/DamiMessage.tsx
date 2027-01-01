import { Text, View } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import { COMPANIONS } from '../../constants/companions';
import { WORD_WRAP } from '../../constants/textWrap';
import { FONT } from '../../constants/typography';
import { useAppState } from '../../contexts/AppStateContext';
import {
  activeSurfaceReply,
  type DamiChatMessage,
  type DamiLocalAction,
  lastRetryBubble,
  latestChange,
  retryTextOf,
  toSurfaceValues,
  type useDamiChat,
} from '../../hooks/useDamiChat';
import type { DamiPlaceActions } from '../../hooks/useDamiPlaceActions';
import type { DamiAction, DamiReply } from '../../types/dami';
import type { DamiPart, DamiSurface } from '../../types/damiSurface';
import { answersTripDate, latestReplyIndex, pickedDateText } from '../../utils/damiConditions';
import { canReportReply } from '../../utils/reportContent';
import { toDateString } from '../../utils/tripDate';
import { visibleTrip } from '../../utils/tripDecided';
import { DamiSurfaceView } from './a2ui/DamiSurfaceView';
import {
  askedNightsOf,
  companionTapAction,
  placeCardPlaces,
  replyLayout,
  sameTripDate,
  surfaceDateAction,
  surfaceValues,
} from './a2ui/surfaceRules';
import { DamiBubble } from './DamiBubble';
import { DamiButton } from './DamiButton';
import { DamiChangeCard } from './DamiChangeCard';
import { DamiPlaceBlock } from './DamiPlaceBlock';
import { ActionRow, SuggestionButton, SuggestionLabel, SuggestionRow } from './damiButtons';
import { localButton, replyHeadline } from './damiCardRules';
import { DamiFloatingContext } from './damiFloating';
import { Appear } from './Entrance';
import { ReportFlagButton } from './ReportFlagButton';
import { StepButtonRow } from './StepButtonRow';
import {
  cardStepOf,
  cardsOfReply,
  replyStepButtons,
  replySuggestions,
  type StepButton,
  showsReadyPlan,
} from './stepButtons';

interface DamiMessageProps {
  chat: ReturnType<typeof useDamiChat>;
  message: DamiChatMessage;
  placeActions: DamiPlaceActions;
  // 머리·말풍선·장소 목록·제안 칩 없이 답에 딸린 부품·변경 카드·버튼만 그린다.
  // 지도에서는 장소를 번호 카드로, 제안을 입력창 위 칩으로 따로 그린다.
  attachmentsOnly?: boolean;
  // 카드와 버튼을 지도 위에 하나씩 띄운다. 바깥이 간격을 주는 View로 감싼다.
  floating?: boolean;
  // 실패·모자란 조건 말풍선에서 바로 이어서 할 수 있는 버튼까지 그린다. 기본은 floating과 같다.
  quickActions?: boolean;
  // 비교 부품의 두 곳에 붙일 지도 핀 번호(contentId → 번호)
  placeNumbers?: ReadonlyMap<string, number>;
  // 다시 보내기 직전에 부른다. 동의를 거절하면 부르지 않는다.
  onRetry?: () => void;
  // 지금 바구니로 새 일정을 만든다(startNewItinerary).
  onPlan: () => void;
  // 지도의 '이대로 일정 만들기'. 만들기 전에 일정 미리보기를 먼저 띄운다. 없으면 onPlan을 부른다.
  onPreviewPlan?: () => void;
  onExplore: () => void;
  onPressDetail: (contentId: string) => void;
  // 비교 부품에서 onPressDetail이 무엇을 여는지 화면 읽기에 알릴 말. 기본은 상세 화면이다.
  detailHint?: string;
  // 변경 카드의 '바구니에서 보기'.
  onOpenBasket: () => void;
  // 담이에게 보내는 말을 바깥이 맡는다(지도 범위를 함께 싣는 등). 없으면 chat.send로 보낸다.
  onSend?: (text: string) => void;
  // 날짜·동행 부품으로 고른 값이 적용된 뒤, 이어서 보낼 말("부모님과 함께")을 준다. 빠뜨리면 대화가 멈춘다.
  onPicked: (text: string) => void;
  // 달력에서 떠나는 날만 고른 동안의 날짜. 아니면 null.
  onDateDraft?: (startDate: string | null) => void;
  // '날짜 정하기'·'날짜 다시 고르기'. 없으면 버튼을 그리지 않는다.
  onPickDate?: () => void;
  // '로그인하기'. 없으면 버튼을 그리지 않는다.
  onLogin?: () => void;
}

const UserSlot = styled(Appear)`
  align-self: flex-end;
  max-width: 80%;
`;

const UserBubble = styled(View)`
  padding: 11px 16px;
  border-radius: 20px;
  border-bottom-right-radius: 6px;
  background-color: ${COLORS.coral600};
`;

const UserText = styled(Text).attrs(WORD_WRAP)`
  font-family: ${FONT.regular};
  font-size: 15px;
  line-height: 22px;
  color: ${COLORS.white};
`;

// 장소 블록은 목록과 버튼 줄을 나란히 돌려준다. 말풍선 안에서는 말풍선 간격이 둘을 띄우므로
// 부품 자리에서도 같은 간격을 준다.
const PlaceCardSlot = styled(View)`
  gap: 12px;
`;

// 장소 카드 부품을 뺀 surface. 지도 패널에서는 같은 장소를 번호 카드로 이미 그린다.
const withoutPlaceCards = (surface: DamiSurface): DamiSurface => ({
  ...surface,
  parts: surface.parts.filter((part) => part.kind !== 'PlaceCard'),
});

type DamiReplyMessage = Extract<DamiChatMessage, { role: 'dami' }>;

// 대화 한 마디. 홈 채팅·지도 대화가 함께 쓴다.
export function DamiMessage(props: DamiMessageProps) {
  return (
    <DamiFloatingContext.Provider value={props.floating ?? false}>
      <MessageBody {...props} />
    </DamiFloatingContext.Provider>
  );
}

function MessageBody({
  chat,
  message,
  placeActions,
  attachmentsOnly = false,
  floating = false,
  quickActions = floating,
  placeNumbers,
  onRetry,
  onPlan,
  onPreviewPlan = onPlan,
  onExplore,
  onPressDetail,
  detailHint,
  onOpenBasket,
  onSend,
  onPicked,
  onDateDraft,
  onPickDate,
  onLogin,
}: DamiMessageProps) {
  const app = useAppState();
  const trip = visibleTrip(app, app.decided);
  const { ctx, toggleCard, addAll, decide, swap, makePlan } = placeActions;

  const send =
    onSend ??
    ((text: string) => {
      chat.send(text).catch((error) => console.warn('[dami] 전송 실패', error));
    });

  const applyParts = (reply: DamiReply, action: DamiAction, picked: string) => {
    chat
      .applyParts(reply, [action])
      .then((applied) => {
        if (applied) onPicked(picked);
      })
      .catch((error) => console.warn('[dami] 부품 적용 실패', error));
  };

  // 장소 블록의 담기·일정·상세 동작. 자리마다 다른 것은 장소와 버튼 표시뿐이다.
  const placeHandlers = {
    ctx,
    onToggle: toggleCard,
    onSwap: swap,
    onAddAll: addAll,
    onPlan: () => makePlan(onPlan),
    onPressDetail,
  };

  // 단계에 맞는 버튼. 지난 답에는 두지 않는다. null이면 단계가 없는 답이라 지금 규칙을 따른다.
  const stepButtonsOf = (replyMessage: DamiReplyMessage): StepButton[] | null => {
    const { reply } = replyMessage;
    if (!reply.step) return null;
    const isLatest = chat.messages[latestReplyIndex(chat.messages)] === replyMessage;
    return isLatest ? replyStepButtons(reply, ctx) : [];
  };

  const pressStepButton = (reply: DamiReply, action: StepButton['action']) => {
    const contents = cardsOfReply(reply).map((card) => card.content);
    switch (action.kind) {
      case 'decide':
        return decide(contents);
      case 'addOnly':
        return addAll(contents);
      case 'say':
        return send(action.text);
    }
  };

  const renderSurface = (
    { reply, frozen }: DamiReplyMessage,
    showBlockPlanButton: boolean,
    buttonsAt: (part: DamiPart | null) => StepButton[] | null,
  ) => {
    const surface =
      attachmentsOnly && reply.surface ? withoutPlaceCards(reply.surface) : reply.surface;
    if (!surface?.parts.length) return null;
    const active = activeSurfaceReply(chat.messages) === reply;
    const values = surfaceValues({
      active,
      live: toSurfaceValues(trip),
      frozen,
      initial: surface.trip,
    });
    return (
      <DamiSurfaceView
        key={surface.surfaceId}
        surface={surface}
        active={active}
        pending={chat.pending}
        values={values}
        ctx={ctx}
        placeNumbers={placeNumbers}
        today={toDateString(new Date())}
        renderPlaceCard={(part, disabled) => (
          <PlaceCardSlot>
            <DamiPlaceBlock
              {...placeHandlers}
              places={placeCardPlaces(surface, part)}
              step={cardStepOf(reply, chat.messages, ctx).step}
              disabled={disabled}
              dimmedByParent={!active}
              showPlanButton={showBlockPlanButton}
              buttons={buttonsAt(part)}
              onPressButton={(action) => pressStepButton(reply, action)}
            />
          </PlaceCardSlot>
        )}
        askedNights={askedNightsOf(reply)}
        onApplyDate={(startDate, nights) => {
          const picked = pickedDateText(startDate, nights);
          // 이미 정한 날짜면 적용할 것이 없다. 고른 말만 보내 대화를 잇는다.
          if (sameTripDate(values.tripDate, startDate, nights) && !chat.isPending()) {
            onPicked(picked);
            return;
          }
          applyParts(reply, surfaceDateAction(startDate, nights), picked);
        }}
        onDateDraft={onDateDraft}
        onTapCompanion={(companion) => {
          const action = companionTapAction(values.companion, companion);
          const label = COMPANIONS.find((option) => option.id === companion)?.label ?? '';
          if (action) applyParts(reply, action, label);
        }}
        onAdd={toggleCard}
        onAsk={send}
        onPlan={() => makePlan(onPlan)}
        onPressDetail={onPressDetail}
        detailHint={detailHint}
      />
    );
  };

  // 조건이 다 찼다는 답인데 장소 카드도 주버튼 부품도 없으면 여기서 일정으로 넘어가게 한다.
  const renderReadyActions = (replyMessage: DamiReplyMessage) => {
    if (!showsReadyPlan(replyMessage, chat.messages, { floating })) return null;
    return (
      <Appear name="ready">
        <ActionRow>
          <DamiButton
            label="이대로 일정 만들기"
            primary
            disabled={chat.pending}
            onPress={() => makePlan(onPreviewPlan)}
          />
          {onPickDate && answersTripDate(replyMessage, chat.messages) ? (
            <DamiButton label="날짜 다시 고르기" disabled={chat.pending} onPress={onPickDate} />
          ) : null}
        </ActionRow>
      </Appear>
    );
  };

  // 답 아래 순서: 고정 장소 블록 → 여행 부품 → 변경 카드 → 제안 칩.
  const renderAttachments = (replyMessage: DamiReplyMessage) => {
    const { reply, change } = replyMessage;
    const layout = replyLayout(reply);
    const suggestions = replySuggestions(reply, ctx);
    const buttons = stepButtonsOf(replyMessage);
    // 답 하나의 카드가 여러 묶음으로 나뉘어도 버튼 줄은 마지막 묶음 아래에 한 번만 둔다.
    const lastBlock =
      reply.surface?.parts.findLast(
        (part) =>
          part.kind === 'PlaceCard' &&
          reply.surface &&
          placeCardPlaces(reply.surface, part).length > 0,
      ) ?? null;
    const buttonsAt = (block: DamiPart | null) => buttons && (block === lastBlock ? buttons : []);
    const { step, blocked } = cardStepOf(reply, chat.messages, ctx);
    const pressButton = (action: StepButton['action']) => pressStepButton(reply, action);
    return (
      <>
        {!attachmentsOnly && (
          <DamiPlaceBlock
            {...placeHandlers}
            places={layout.fixedPlaces}
            step={step}
            disabled={chat.pending}
            blocked={blocked}
            showPlanButton={layout.showFixedPlanButton}
            buttons={buttonsAt(null)}
            onPressButton={pressButton}
          />
        )}
        {renderSurface(replyMessage, layout.showBlockPlanButton, buttonsAt)}
        {!attachmentsOnly && buttons && !lastBlock && !layout.fixedPlaces.length && (
          <StepButtonRow buttons={buttons} disabled={chat.pending} onPress={pressButton} />
        )}
        {change && (
          <DamiChangeCard
            change={change}
            isLatest={reply === latestChange(chat.messages)?.reply}
            pending={chat.pending}
            undoneSpoken={quickActions && replyMessage === chat.messages.at(-1)}
            onOpenBasket={onOpenBasket}
            onUndo={() => {
              chat.undo(reply).catch((error) => console.warn('[dami] 되돌리기 실패', error));
            }}
          />
        )}
        {renderReadyActions(replyMessage)}
        {!attachmentsOnly &&
          layout.showSuggestions &&
          reply === chat.lastReply &&
          suggestions.length > 0 && (
            <Appear name="suggestions">
              <SuggestionRow accessibilityLabel="이렇게 말해 보세요">
                {suggestions.map((suggestion) => (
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
            </Appear>
          )}
      </>
    );
  };

  if (message.role === 'user') {
    if (attachmentsOnly) return null;
    return (
      <UserSlot name="bubble">
        <UserBubble>
          <UserText>{message.text}</UserText>
        </UserBubble>
      </UserSlot>
    );
  }

  if (message.role === 'dami') {
    const attachments = renderAttachments(message);
    if (attachmentsOnly) return attachments;
    const { mood, text } = quickActions ? replyHeadline(message) : message.reply;
    return (
      <DamiBubble
        mood={mood}
        text={text}
        flag={
          canReportReply(message, text) && (
            <ReportFlagButton
              reported={message.reported === true}
              onPress={() => chat.report(message)}
            />
          )
        }
      >
        {attachments}
      </DamiBubble>
    );
  }

  // 다시 보내기는 가장 최근 실패 말풍선에만 둔다.
  const canRetry = message === lastRetryBubble(chat.messages) && retryTextOf(message) !== undefined;
  // 지난 말풍선의 이어 하기 버튼은 지금 상황과 어긋날 수 있어 마지막 말풍선에만 둔다.
  const isLast = message === chat.messages[chat.messages.length - 1];
  const buttons = message.actions.flatMap((action) => {
    const button = localButton(action, {
      canRetry,
      quickActions: quickActions && isLast,
      onMap: quickActions,
      ctx,
    });
    if (!button) return [];
    const handlers: Record<DamiLocalAction['kind'], (() => void) | undefined> = {
      retry: () => {
        chat.retry(message, onRetry).catch((error) => console.warn('[dami] 재전송 실패', error));
      },
      explore: onExplore,
      login: onLogin,
      basket: onOpenBasket,
      say: () => action.kind === 'say' && send(action.text),
      pickDate: onPickDate,
      addPlaces: () => action.kind === 'addPlaces' && addAll(action.contents),
    };
    const onPress = handlers[action.kind];
    return onPress ? [{ ...button, key: `${action.kind}-${button.label}`, onPress }] : [];
  });
  const row = buttons.length > 0 && (
    <Appear name="actions">
      <ActionRow>
        {buttons.map(({ key, label, primary, blocked, onPress }) => (
          <DamiButton
            key={key}
            label={label}
            primary={primary}
            disabled={blocked && chat.pending}
            onPress={onPress}
          />
        ))}
      </ActionRow>
    </Appear>
  );
  if (attachmentsOnly) return row || null;
  return (
    <DamiBubble mood={message.mood} text={message.text}>
      {row}
    </DamiBubble>
  );
}
