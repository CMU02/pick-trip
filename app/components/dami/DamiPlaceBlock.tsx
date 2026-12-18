import { View } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import type { Content } from '../../types/content';
import type { DamiReply } from '../../types/dami';
import { DamiPlaceCard } from './DamiPlaceCard';
import { ActionButton, ActionLabel, ActionRow } from './damiButtons';
import { type CardContext, cardActionState, isMixedRegionGroup } from './damiCardRules';

interface DamiPlaceBlockProps {
  places: DamiReply['places'];
  ctx: CardContext;
  disabled: boolean;
  // 지난 답 부품 자리처럼 바깥이 이미 흐리면 버튼 자체 흐림을 끈다(damiButtons)
  dimmedByParent?: boolean;
  // 같은 답에 주버튼 부품이 있으면 "이대로 일정 만들기"를 숨긴다.
  showPlanButton: boolean;
  onToggle: (content: Content) => void;
  onAddAll: (contents: Content[]) => void;
  onPlan: () => void;
  onPressDetail: (contentId: string) => void;
}

const PlaceList = styled(View)`
  border-width: 1px;
  border-color: ${COLORS.lineCard};
  border-radius: 18px;
  background-color: ${COLORS.white};
  overflow: hidden;
`;

// 담이가 보여 준 장소 카드 목록과 그 아래 모두 담기·일정 만들기 버튼.
export function DamiPlaceBlock({
  places,
  ctx,
  disabled,
  dimmedByParent = false,
  showPlanButton,
  onToggle,
  onAddAll,
  onPlan,
  onPressDetail,
}: DamiPlaceBlockProps) {
  if (places.length === 0) return null;
  const showAddAll =
    !isMixedRegionGroup(places) && places.some((p) => cardActionState(p.content, ctx).showAdd);

  return (
    <>
      <PlaceList>
        {places.map(({ content, reason }, index) => {
          const state = cardActionState(content, ctx);
          return (
            <DamiPlaceCard
              key={content.id}
              content={content}
              reason={reason}
              first={index === 0}
              showAdd={state.showAdd}
              added={state.added}
              disabled={disabled}
              onPress={() => onPressDetail(content.id)}
              onToggle={() => onToggle(content)}
            />
          );
        })}
      </PlaceList>
      {(showAddAll || showPlanButton) && (
        <ActionRow>
          {showAddAll && (
            <ActionButton
              accessibilityRole="button"
              $primary
              disabled={disabled}
              $dimmedByParent={dimmedByParent}
              onPress={() => onAddAll(places.map((p) => p.content))}
              activeOpacity={0.8}
            >
              <ActionLabel $primary>모두 바구니에 담기</ActionLabel>
            </ActionButton>
          )}
          {showPlanButton && (
            <ActionButton
              accessibilityRole="button"
              disabled={disabled}
              $dimmedByParent={dimmedByParent}
              onPress={onPlan}
              activeOpacity={0.8}
            >
              <ActionLabel>이대로 일정 만들기</ActionLabel>
            </ActionButton>
          )}
        </ActionRow>
      )}
    </>
  );
}
