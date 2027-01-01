import { useIsFocused } from '@react-navigation/native';
import { useEffect, useRef, useState } from 'react';
import { Keyboard, Text, View } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import { TAB_BAR_GAP, TAB_BAR_TOTAL } from '../../constants/layout';
import { FONT } from '../../constants/typography';
import { useAppState } from '../../contexts/AppStateContext';
import { useCurrentMissing } from '../../hooks/useCurrentMissing';
import { confirmRegionChange, toSurfaceValues, type useDamiChat } from '../../hooks/useDamiChat';
import { useDamiPlaceActions } from '../../hooks/useDamiPlaceActions';
import { announceOnIos } from '../../hooks/useIosAnnouncement';
import { useKeyboardHeight } from '../../hooks/useKeyboardHeight';
import type { TopFadeScrollProps } from '../../hooks/useTopFade';
import { LIQUID_GLASS } from '../../services/liquidGlass';
import { pickedDateText } from '../../utils/damiConditions';
import { floatingDockBottom, floatingDockScrollBottom } from '../../utils/glassLayout';
import { withRo } from '../../utils/josa';
import { otherTalkRegion, regionNameOf, talkStartLabel } from '../../utils/talks';
import { toDateString } from '../../utils/tripDate';
import { visibleTrip } from '../../utils/tripDecided';
import { GlassBottomFade } from '../atoms/GlassBottomFade';
import { DatePickerPart } from '../dami/a2ui/DatePickerPart';
import { surfaceDateAction } from '../dami/a2ui/surfaceRules';
import { DamiButton } from '../dami/DamiButton';
import { ActionRow } from '../dami/damiButtons';
import { replyHeadline } from '../dami/damiCardRules';
import { markDrawn } from '../dami/entranceRules';
import { movingRegionName, spokenAloud } from '../map/conversationRules';
import { DamiSpeech } from '../map/MapBubbles';
import { MapChatLog } from '../map/MapChatLog';
import { MapAskDock } from '../molecules/MapAskDock';
import { NoticeStrong, TalkNotice } from './TalkNotice';
import { otherRegionNotice } from './talkRules';

const SWITCH_FAILED = '바꾸는 중에 문제가 생겼어요. 바구니를 확인해 주세요';
const HINTS = ['이어서 물어보세요'];

// 재기 전 입력창 묶음의 어림 높이. 0에서 시작하면 대화를 열 때 본문이 한 번 밀린다.
const DOCK_HEIGHT = 52 + TAB_BAR_GAP;

const Fill = styled(View)`
  flex: 1;
`;

const StartedAt = styled(Text)`
  text-align: center;
  font-family: ${FONT.regular};
  font-size: 12.5px;
  line-height: 18px;
  color: ${COLORS.gray500};
`;

interface TalkConversationProps {
  chat: ReturnType<typeof useDamiChat>;
  // 이 대화를 시작한 때(epoch ms). 아직 모르면 null.
  createdAt: number | null;
  // 유리 화면에서 본문 위에 떠 있는 머리의 높이(상태 표시줄 포함)
  topInset: number;
  insetBottom: number;
  // 머리 뒤 흐림을 켜고 끄는 스크롤 처리(useTopFade)
  scrollProps?: TopFadeScrollProps;
  notify: (text: string) => void;
  onPlan: () => void;
  onBrowse: () => void;
  onOpenBasket: () => void;
  onLogin: () => void;
  onPressDetail: (contentId: string) => void;
}

// 대화 하나를 크게 보고 이어서 묻는다. 대화가 바뀌면 바깥이 key로 새로 그려, 읽던 자리와 쓰던 글이 이어지지 않게 한다.
export function TalkConversation({
  chat: sharedChat,
  createdAt,
  topInset,
  insetBottom,
  scrollProps,
  notify,
  onPlan,
  onBrowse,
  onOpenBasket,
  onLogin,
  onPressDetail,
}: TalkConversationProps) {
  // 자식이 등장 여부를 정하기 전에 적어야 해서 첫 렌더에서 한 번 부른다.
  useState(() => markDrawn(sharedChat.messages));
  const app = useAppState();
  const trip = visibleTrip(app, app.decided);
  const focused = useIsFocused();
  const send = (text: string) => sharedChat.send(text, { onStart: () => Keyboard.dismiss() });
  const placeActions = useDamiPlaceActions(sharedChat, notify, send);
  const chat = useCurrentMissing(sharedChat, placeActions.missing);
  const { messages } = chat;

  const previewPlan = () => {
    Keyboard.dismiss();
    chat.previewPlan();
  };

  const tripRegionId = trip.selectedRegions[0] ?? null;
  const tripRegionName = regionNameOf(tripRegionId);
  const other = otherTalkRegion(messages, tripRegionId);
  const notice =
    other && tripRegionName
      ? otherRegionNotice(other.name, {
          regionName: tripRegionName,
          nights: trip.tripDate?.nights ?? null,
        })
      : null;

  const switching = useRef(false);
  const switchRegion = async (region: { id: string; name: string }) => {
    if (switching.current || chat.isPending()) return;
    switching.current = true;
    try {
      const confirmed =
        !app.hasBasketItems ||
        (await confirmRegionChange({
          from: tripRegionName,
          to: region.name,
          count: app.selectedIds.length,
        }));
      if (!confirmed) return;
      await app.setTripRegion(region.id);
      const changed = `${withRo(region.name)} 바꿨어요`;
      notify(changed);
      announceOnIos(changed);
    } catch (error) {
      console.warn('[talks] 지역 바꾸기 실패', error);
      notify(SWITCH_FAILED);
      announceOnIos(SWITCH_FAILED);
    } finally {
      switching.current = false;
    }
  };

  // 물음 바로 아래에 달력을 편다. 뒤에 말이 붙거나 날짜가 정해지면 저절로 접힌다.
  const [dateAskedAt, setDateAskedAt] = useState<number | null>(null);
  const pickingDate = dateAskedAt === messages.length && !trip.tripDate;
  const pickDate = (startDate: string, nights: number) => {
    chat
      .applyConditions([surfaceDateAction(startDate, nights)])
      .then(async (applied) => {
        if (applied) await send(pickedDateText(startDate, nights));
      })
      .catch((error) => console.warn('[dami] 날짜 적용 실패', error));
  };

  // iOS에는 live region이 없어 새로 온 답을 직접 읽어 준다.
  const last = messages.at(-1);
  const heard =
    !last || last.role === 'user' || movingRegionName(last, chat, placeActions.ctx) !== null
      ? null
      : (last.role === 'dami' ? replyHeadline(last) : last).text;
  const spoken = { count: messages.length, text: heard };
  const spokenRef = useRef(spoken);
  useEffect(() => {
    const text = spokenAloud(spokenRef.current, spoken);
    spokenRef.current = spoken;
    if (text !== null && focused) announceOnIos(text);
  });

  const [dockHeight, setDockHeight] = useState(DOCK_HEIGHT);
  // 유리가 아니면 화면의 KeyboardAvoidingView가 입력창을 올린다.
  const keyboardHeight = useKeyboardHeight(LIQUID_GLASS && focused);
  const dockBottom = floatingDockBottom({ keyboardHeight, followKeyboard: true, insetBottom });

  const dock = (
    <MapAskDock
      chips={[]}
      hints={HINTS}
      inputLabel="담이에게 이어서 묻기"
      onSend={send}
      pending={chat.pending}
      awaiting={chat.awaitingReply}
      bottomInset={LIQUID_GLASS ? 0 : TAB_BAR_TOTAL}
    />
  );

  return (
    <Fill>
      <MapChatLog
        chat={chat}
        placeActions={placeActions}
        topInset={topInset}
        scrollProps={scrollProps}
        bottomInset={LIQUID_GLASS ? floatingDockScrollBottom(dockHeight, dockBottom, 0) : 0}
        header={
          <>
            {notice && (
              <TalkNotice icon="location-outline">
                {notice.before}
                <NoticeStrong>{notice.strong}</NoticeStrong>
                {notice.after}
              </TalkNotice>
            )}
            {createdAt !== null && <StartedAt>{talkStartLabel(createdAt, Date.now())}</StartedAt>}
          </>
        }
        footer={
          <>
            {pickingDate && (
              <>
                <DamiSpeech mood="happy" text="언제 떠나세요?" flat />
                <DatePickerPart
                  values={toSurfaceValues(trip)}
                  today={toDateString(new Date())}
                  disabled={chat.pending}
                  onApply={pickDate}
                />
                <ActionRow>
                  <DamiButton label="나중에 정하기" onPress={() => setDateAskedAt(null)} />
                </ActionRow>
              </>
            )}
            {other && (
              <ActionRow>
                <DamiButton
                  label={`${withRo(other.name)} 바꾸고 이어 가기`}
                  disabled={chat.pending}
                  onPress={() => switchRegion(other)}
                />
              </ActionRow>
            )}
          </>
        }
        typingText="담이가 답하고 있어요"
        hideAnswerButtons={other !== null}
        onPeek={onPressDetail}
        peekHint="장소 상세를 열어요"
        onSend={send}
        onPlan={onPlan}
        onPreviewPlan={previewPlan}
        onBrowse={onBrowse}
        onOpenBasket={onOpenBasket}
        onPicked={send}
        onPickDate={() => {
          Keyboard.dismiss();
          setDateAskedAt(messages.length);
        }}
        onLogin={onLogin}
      />
      {LIQUID_GLASS ? (
        <>
          <GlassBottomFade height={dockBottom + dockHeight} />
          <View
            style={{ position: 'absolute', left: 0, right: 0, bottom: dockBottom }}
            pointerEvents="box-none"
            onLayout={(event) => setDockHeight(event.nativeEvent.layout.height)}
          >
            {dock}
          </View>
        </>
      ) : (
        dock
      )}
    </Fill>
  );
}
