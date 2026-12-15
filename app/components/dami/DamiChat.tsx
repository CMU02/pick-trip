import { useEffect, useRef, useState } from 'react';
import { ScrollView, Text, TouchableOpacity, View } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import { FONT } from '../../constants/typography';
import { useAppState } from '../../contexts/AppStateContext';
import {
  confirmRegionChange,
  type DamiChange,
  type DamiChatMessage,
  lastRetryBubble,
  latestChange,
  retryTextOf,
  type useDamiChat,
} from '../../hooks/useDamiChat';
import type { Content } from '../../types/content';
import type { DamiReply } from '../../types/dami';
import { withEulReul } from '../../utils/josa';
import { DamiBubble } from './DamiBubble';
import { DamiChangeCard } from './DamiChangeCard';
import { DamiPlaceCard } from './DamiPlaceCard';
import { cardActionState, isMixedRegionGroup, missingForPlan } from './damiCardRules';

interface DamiChatProps {
  chat: ReturnType<typeof useDamiChat>;
  // 지금 바구니로 새 일정을 만든다(startNewItinerary).
  onPlan: () => void;
  onExplore: () => void;
  onPressDetail: (contentId: string) => void;
  // 변경 카드의 '바구니에서 보기'.
  onOpenBasket: () => void;
}

const NOTICE_MS = 2200;
const ADD_FAILED = '바구니에 담지 못했어요. 다시 시도해 주세요.';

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

const PlaceList = styled(View)`
  border-width: 1px;
  border-color: ${COLORS.lineCard};
  border-radius: 18px;
  background-color: ${COLORS.white};
  overflow: hidden;
`;

const ActionRow = styled(View)`
  flex-direction: row;
  flex-wrap: wrap;
  gap: 8px;
`;

// 담기·일정 만들기 같은 주요 버튼. 주 버튼(모두 담기·다시 보내기)만 브랜드 색으로 강조한다.
const ActionButton = styled(TouchableOpacity)<{ $primary?: boolean }>`
  height: 40px;
  padding-horizontal: 16px;
  border-radius: 20px;
  justify-content: center;
  border-width: 1px;
  border-color: ${({ $primary }) => ($primary ? COLORS.coral500 : COLORS.lineStrong)};
  background-color: ${({ $primary }) => ($primary ? COLORS.coral500 : COLORS.white)};
  opacity: ${({ disabled }) => (disabled ? 0.4 : 1)};
`;

const ActionLabel = styled(Text)<{ $primary?: boolean }>`
  font-family: ${FONT.semibold};
  font-size: 13px;
  color: ${({ $primary }) => ($primary ? COLORS.white : COLORS.ink900)};
`;

// 담이가 이어서 말해 보라고 건네는 문장. 주요 버튼보다 작은 연회색 알약이다.
const SuggestionRow = styled(View)`
  flex-direction: row;
  flex-wrap: wrap;
  gap: 6px;
`;

const SuggestionButton = styled(TouchableOpacity)`
  height: 32px;
  padding-horizontal: 12px;
  border-radius: 16px;
  justify-content: center;
  background-color: ${COLORS.bgSoft};
  opacity: ${({ disabled }) => (disabled ? 0.4 : 1)};
`;

const SuggestionLabel = styled(Text)`
  font-family: ${FONT.medium};
  font-size: 12px;
  color: ${COLORS.ink700};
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
  const {
    selectedIds,
    selectedRegions,
    hasBasketItems,
    tripDate,
    handleToggleContent,
    setTripRegion,
    addPlaces,
  } = useAppState();
  const ctx = { selectedIds, regionId: selectedRegions[0] ?? null, hasBasketItems };
  const scrollRef = useRef<ScrollView>(null);
  // 앱에 공용 토스트가 없어 채팅 위에 잠깐 띄우는 안내로 대신한다.
  const [notice, setNotice] = useState<string | null>(null);
  const retryBubble = lastRetryBubble(chat.messages);
  const latestChangeReply = latestChange(chat.messages)?.reply;
  // 담는 중에 ＋·모두 담기를 또 누르면 지역 확인·담기가 겹친다. 끝날 때까지 다음 탭은 무시한다.
  const addingRef = useRef(false);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  const reportAddFailure = (error: unknown) => {
    console.warn('[dami] 바구니 담기 실패', error);
    setNotice(ADD_FAILED);
  };

  const runAdd = (task: () => Promise<void>) => {
    if (addingRef.current) return;
    addingRef.current = true;
    task()
      .catch(reportAddFailure)
      .finally(() => {
        addingRef.current = false;
      });
  };

  // 여행 지역과 다른 장소는 그 지역으로 바꾼 뒤 담는다(바구니가 비워지므로 차 있으면 먼저 묻는다).
  // 같은 지역 안에서 담고 빼는 것은 다른 화면과 같은 handleToggleContent로 한다.
  const toggleCard = async (content: Content) => {
    const { added, needsRegionConfirm } = cardActionState(content, ctx);
    if (added || content.regionId === ctx.regionId) {
      // 실패는 handleToggleContent가 알림으로 알리므로 성공했을 때만 안내한다.
      if (await handleToggleContent(content)) {
        setNotice(`${withEulReul(content.name)} 바구니${added ? '에서 뺐어요' : '에 담았어요'}`);
      }
      return;
    }
    if (needsRegionConfirm && !(await confirmRegionChange())) return;
    await setTripRegion(content.regionId);
    await addPlaces([content]);
    setNotice(`${withEulReul(content.name)} 바구니에 담았어요`);
  };

  // 지역이 섞이거나 담을 수 있는 카드가 없는 묶음에서는 버튼을 숨기므로 여기 오는 카드는 한 지역이다.
  const addAll = async (contents: Content[]) => {
    const addable = contents.filter((c) => cardActionState(c, ctx).showAdd);
    const [first] = addable;
    // 지역을 바꾸면 바구니가 비워지므로 이미 담긴(✓) 카드도 다시 담는다.
    const changeRegion = first !== undefined && first.regionId !== ctx.regionId;
    const toAdd = changeRegion ? addable : addable.filter((c) => !selectedIds.includes(c.id));
    if (!toAdd.length) {
      setNotice('이미 모두 담았어요');
      return;
    }
    if (changeRegion) {
      if (hasBasketItems && !(await confirmRegionChange())) return;
      await setTripRegion(first.regionId);
    }
    await addPlaces(toAdd);
    setNotice(`${toAdd.length}곳을 바구니에 담았어요`);
  };

  // 지금 바구니·조건으로 판단한다(답의 readyToPlan은 답 이후 담고 뺀 것을 모른다).
  // 모자라면 담이가 그 조건을 묻는다. 보여 준 카드를 자동으로 담지는 않는다.
  const makePlan = () => {
    const missing = missingForPlan({
      hasRegion: ctx.regionId !== null,
      hasTripDate: tripDate !== null,
      basketCount: selectedIds.length,
    });
    if (missing.length) chat.showMissing(missing);
    else onPlan();
  };

  const send = (text: string) => {
    chat.send(text).catch((error) => console.warn('[dami] 전송 실패', error));
  };

  const renderReply = (reply: DamiReply, change?: DamiChange) => (
    <DamiBubble mood={reply.mood} text={reply.text}>
      {reply.places.length > 0 && (
        <>
          <PlaceList>
            {reply.places.map(({ content, reason }, index) => {
              const state = cardActionState(content, ctx);
              return (
                <DamiPlaceCard
                  key={content.id}
                  content={content}
                  reason={reason}
                  first={index === 0}
                  showAdd={state.showAdd}
                  added={state.added}
                  disabled={chat.pending}
                  onPress={() => onPressDetail(content.id)}
                  onToggle={() => runAdd(() => toggleCard(content))}
                />
              );
            })}
          </PlaceList>
          <ActionRow>
            {!isMixedRegionGroup(reply.places) &&
              reply.places.some((p) => cardActionState(p.content, ctx).showAdd) && (
                <ActionButton
                  accessibilityRole="button"
                  $primary
                  disabled={chat.pending}
                  onPress={() => runAdd(() => addAll(reply.places.map((p) => p.content)))}
                  activeOpacity={0.8}
                >
                  <ActionLabel $primary>모두 바구니에 담기</ActionLabel>
                </ActionButton>
              )}
            <ActionButton
              accessibilityRole="button"
              disabled={chat.pending}
              onPress={makePlan}
              activeOpacity={0.8}
            >
              <ActionLabel>이대로 일정 만들기</ActionLabel>
            </ActionButton>
          </ActionRow>
        </>
      )}
      {change && (
        <DamiChangeCard
          change={change}
          isLatest={reply === latestChangeReply}
          pending={chat.pending}
          onOpenBasket={onOpenBasket}
          onUndo={() => {
            chat.undo(reply).catch((error) => console.warn('[dami] 되돌리기 실패', error));
          }}
        />
      )}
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
        return renderReply(message.reply, message.change);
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
