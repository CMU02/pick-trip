import { View } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import type { Content } from '../../types/content';
import type { DamiReply, DamiStepName } from '../../types/dami';
import { DamiPlaceCard } from './DamiPlaceCard';
import { ActionButton, ActionLabel, ActionRow } from './damiButtons';
import {
  type CardContext,
  cardActionState,
  cardAddMode,
  isMixedRegionGroup,
} from './damiCardRules';
import { Appear } from './Entrance';
import { cardWithNext } from './entranceRules';
import { StepButtonRow } from './StepButtonRow';
import type { StepButton } from './stepButtons';

interface DamiPlaceBlockProps {
  places: DamiReply['places'];
  ctx: CardContext;
  // cardStepOf의 단계
  step: DamiStepName | null;
  disabled: boolean;
  // 지난 휴무 답이라 막은 카드(cardStepOf). 바깥이 흐리지 않은 자리에서만 준다.
  blocked?: boolean;
  // 지난 답 부품 자리처럼 바깥이 이미 흐리면 버튼 자체 흐림을 끈다(damiButtons)
  dimmedByParent?: boolean;
  // 같은 답에 주버튼 부품이 있으면 "이대로 일정 만들기"를 숨긴다.
  showPlanButton: boolean;
  // 단계에 맞는 버튼. null이면 모두 담기·일정 만들기를 지금 규칙대로 그린다.
  buttons: StepButton[] | null;
  onPressButton: (action: StepButton['action']) => void;
  onToggle: (content: Content) => void;
  onSwap: (content: Content) => void;
  onAddAll: (contents: Content[]) => void;
  onPlan: () => void;
  onPressDetail: (contentId: string) => void;
}

// 줄이 한 줄씩 나타나도록 테두리와 바탕은 뒤에 따로 깐다. 안쪽 여백 1px이 테두리 자리다.
const PlaceList = styled(View)`
  padding: 1px;
  border-radius: 18px;
  overflow: hidden;
`;

const ListFrame = styled(Appear)`
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  border-width: 1px;
  border-color: ${COLORS.lineCard};
  border-radius: 18px;
  background-color: ${COLORS.white};
`;

// 담이가 보여 준 장소 카드 목록과 그 아래 버튼 줄.
export function DamiPlaceBlock({
  places,
  ctx,
  step,
  disabled,
  blocked = false,
  dimmedByParent = false,
  showPlanButton,
  buttons,
  onPressButton,
  onToggle,
  onSwap,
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
        <ListFrame name="places" withNext />
        {places.map(({ content, reason }, index) => {
          const state = cardActionState(content, ctx);
          return (
            <Appear
              key={content.id}
              name={`place-${content.id}`}
              withNext={cardWithNext(index, places.length)}
            >
              <DamiPlaceCard
                content={content}
                reason={reason}
                first={index === 0}
                addMode={cardAddMode(step, state)}
                added={state.added}
                gone={state.gone}
                disabled={disabled || blocked}
                dimmed={blocked}
                onPress={() => onPressDetail(content.id)}
                onToggle={() => onToggle(content)}
                onSwap={() => onSwap(content)}
              />
            </Appear>
          );
        })}
      </PlaceList>
      {buttons && <StepButtonRow buttons={buttons} disabled={disabled} onPress={onPressButton} />}
      {!buttons && (showAddAll || showPlanButton) && (
        <Appear name="place-actions">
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
        </Appear>
      )}
    </>
  );
}
