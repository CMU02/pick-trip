import { useEffect, useRef, useState } from 'react';
import { ScrollView, Text, TouchableOpacity, View } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import { FONT } from '../../constants/typography';
import { useAppState } from '../../contexts/AppStateContext';
import {
  confirmRegionChange,
  type DamiChatMessage,
  lastRetryBubble,
  retryTextOf,
  type useDamiChat,
} from '../../hooks/useDamiChat';
import type { Content } from '../../types/content';
import type { DamiReply } from '../../types/dami';
import { DamiBubble } from './DamiBubble';
import { DamiPlaceCard } from './DamiPlaceCard';
import { cardActionState, isMixedRegionGroup, missingForPlan } from './damiCardRules';

interface DamiChatProps {
  chat: ReturnType<typeof useDamiChat>;
  // 지금 바구니로 새 일정을 만든다(startNewItinerary).
  onPlan: () => void;
  onExplore: () => void;
  onPressDetail: (contentId: string) => void;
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
  background-color: ${COLORS.gray900};
`;

const UserText = styled(Text)`
  font-family: ${FONT.regular};
  font-size: 15px;
  line-height: 22px;
  color: ${COLORS.white};
`;

const PlaceList = styled(View)`
  border-width: 1px;
  border-color: ${COLORS.gray100};
  border-radius: 18px;
  background-color: ${COLORS.white};
  overflow: hidden;
`;

const ActionRow = styled(View)`
  flex-direction: row;
  flex-wrap: wrap;
  gap: 8px;
`;

const ActionButton = styled(TouchableOpacity)<{ $primary?: boolean }>`
  height: 40px;
  padding-horizontal: 16px;
  border-radius: 20px;
  justify-content: center;
  border-width: 1px;
  border-color: ${({ $primary }) => ($primary ? COLORS.gray900 : COLORS.gray300)};
  background-color: ${({ $primary }) => ($primary ? COLORS.gray900 : COLORS.white)};
  opacity: ${({ disabled }) => (disabled ? 0.4 : 1)};
`;

const ActionLabel = styled(Text)<{ $primary?: boolean }>`
  font-family: ${FONT.semibold};
  font-size: 13px;
  color: ${({ $primary }) => ($primary ? COLORS.white : COLORS.gray900)};
`;

const Notice = styled(View)`
  position: absolute;
  top: 8px;
  align-self: center;
  padding: 9px 16px;
  border-radius: 999px;
  background-color: ${COLORS.gray900};
`;

const NoticeText = styled(Text)`
  font-family: ${FONT.medium};
  font-size: 12px;
  color: ${COLORS.white};
`;

export function DamiChat({ chat, onPlan, onExplore, onPressDetail }: DamiChatProps) {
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

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  const reportAddFailure = (error: unknown) => {
    console.warn('[dami] 바구니 담기 실패', error);
    setNotice(ADD_FAILED);
  };

  // 여행 지역과 다른 장소는 그 지역으로 바꾼 뒤 담는다(바구니가 비워지므로 차 있으면 먼저 묻는다).
  // 같은 지역 안에서 담고 빼는 것은 다른 화면과 같은 handleToggleContent로 한다.
  const toggleCard = async (content: Content) => {
    const { added, needsRegionConfirm } = cardActionState(content, ctx);
    if (added || content.regionId === ctx.regionId) {
      await handleToggleContent(content);
      setNotice(`'${content.name}' 바구니${added ? '에서 뺐어요' : '에 담았어요'}`);
      return;
    }
    if (needsRegionConfirm && !(await confirmRegionChange())) return;
    await setTripRegion(content.regionId);
    await addPlaces([content]);
    setNotice(`'${content.name}' 바구니에 담았어요`);
  };

  // 지역이 섞인 묶음에서는 버튼을 숨기므로 여기 오는 카드는 한 지역이다.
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

  // readyToPlan이 아니면 담이가 모자란 조건을 묻는다. 보여 준 카드를 자동으로 담지는 않는다.
  // 답 이후 바구니가 바뀌었을 수 있어 바구니 탭 CTA와 같은 조건을 지금 상태로 한 번 더 본다.
  const makePlan = () => {
    const missing = missingForPlan({
      hasTripDate: tripDate !== null,
      basketCount: selectedIds.length,
    });
    if (chat.lastReply?.readyToPlan && !missing.length) onPlan();
    else chat.showMissing(missing.length ? missing : (chat.lastReply?.missing ?? []));
  };

  const send = (text: string) => {
    chat.send(text).catch((error) => console.warn('[dami] 전송 실패', error));
  };

  const renderReply = (reply: DamiReply) => (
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
                  onToggle={() => {
                    toggleCard(content).catch(reportAddFailure);
                  }}
                />
              );
            })}
          </PlaceList>
          <ActionRow>
            {!isMixedRegionGroup(reply.places) && (
              <ActionButton
                $primary
                disabled={chat.pending}
                onPress={() => {
                  addAll(reply.places.map((p) => p.content)).catch(reportAddFailure);
                }}
                activeOpacity={0.8}
              >
                <ActionLabel $primary>모두 바구니에 담기</ActionLabel>
              </ActionButton>
            )}
            <ActionButton disabled={chat.pending} onPress={makePlan} activeOpacity={0.8}>
              <ActionLabel>이대로 일정 만들기</ActionLabel>
            </ActionButton>
          </ActionRow>
        </>
      )}
      {reply === chat.lastReply && reply.suggestions.length > 0 && (
        <ActionRow>
          {reply.suggestions.map((suggestion) => (
            <ActionButton
              key={suggestion}
              disabled={chat.pending}
              onPress={() => send(suggestion)}
              activeOpacity={0.8}
            >
              <ActionLabel>{suggestion}</ActionLabel>
            </ActionButton>
          ))}
        </ActionRow>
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
        return renderReply(message.reply);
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
                  <ActionButton onPress={onExplore} activeOpacity={0.8}>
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
        contentContainerStyle={{ gap: 22, paddingHorizontal: 14, paddingVertical: 14 }}
        onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}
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
