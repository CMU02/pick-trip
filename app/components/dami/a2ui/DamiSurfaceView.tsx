import type { ReactNode } from 'react';
import { View } from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';
import styled from 'styled-components';
import type { CompanionType } from '../../../types/companion';
import type { Content } from '../../../types/content';
import type { DamiPart, DamiSurface, DamiSurfaceValues } from '../../../types/damiSurface';
import type { CardContext } from '../damiCardRules';
import { AskDamiPart } from './AskDamiPart';
import { CompanionPickerPart } from './CompanionPickerPart';
import { DatePickerPart } from './DatePickerPart';
import { PlaceComparePart } from './PlaceComparePart';
import { PlanPreviewPart } from './PlanPreviewPart';
import { PrimaryButtonPart } from './PrimaryButtonPart';

type PlaceCardPart = Extract<DamiPart, { kind: 'PlaceCard' }>;

interface DamiSurfaceViewProps {
  surface: DamiSurface;
  // 뒤에 사용자 말이 없는 마지막 답의 surface인지(activeSurfaceReply)
  active: boolean;
  // 담이 답이나 부품 적용을 기다리는 중
  pending: boolean;
  // 이 화면이 열린 뒤 도착한 답만 부품을 차례로 등장시킨다
  animate: boolean;
  values: DamiSurfaceValues;
  ctx: CardContext;
  today: string;
  // 장소카드 자리는 채팅의 장소 블록을 그대로 쓴다
  renderPlaceCard: (part: PlaceCardPart, disabled: boolean) => ReactNode;
  onApplyDate: (startDate: string, nights: number) => void;
  onTapCompanion: (companion: CompanionType) => void;
  onAdd: (content: Content) => void;
  onAsk: (userMessage: string) => void;
  onPlan: () => void;
  onPressDetail: (contentId: string) => void;
}

const PART_STAGGER_MS = 60;

// 지난 답의 부품은 흐리게 둔다. 흐림은 등장 효과가 붙은 View가 아니라 바깥에 줘서
// 등장 애니메이션이 끝날 때 투명도가 덮어써지지 않게 한다.
const Parts = styled(View)<{ $inactive: boolean }>`
  gap: 12px;
  opacity: ${({ $inactive }) => ($inactive ? 0.5 : 1)};
`;

// 담이가 고른 부품을 순서대로 그린다. 지난 답이거나 기다리는 중이면 조작 버튼만 막고,
// 상세 보기는 열어 둔다(그래서 pointerEvents로 통째로 막지 않는다).
export function DamiSurfaceView(props: DamiSurfaceViewProps) {
  const { surface, active, pending, animate } = props;
  const reduceMotion = useReducedMotion();
  const disabled = !active || pending;
  const entering = animate && !reduceMotion;

  return (
    <Parts $inactive={!active}>
      {surface.parts.map((part, index) => {
        const content = renderPart(part, disabled, props);
        return entering ? (
          <Animated.View key={part.id} entering={FadeInDown.delay(index * PART_STAGGER_MS)}>
            {content}
          </Animated.View>
        ) : (
          <View key={part.id}>{content}</View>
        );
      })}
    </Parts>
  );
}

function renderPart(part: DamiPart, disabled: boolean, props: DamiSurfaceViewProps): ReactNode {
  switch (part.kind) {
    case 'PlaceCard':
      return props.renderPlaceCard(part, disabled);
    case 'DatePicker':
      return (
        <DatePickerPart
          values={props.values}
          today={props.today}
          disabled={disabled}
          onApply={props.onApplyDate}
        />
      );
    case 'CompanionPicker':
      return (
        <CompanionPickerPart
          value={props.values.companion}
          options={part.options}
          disabled={disabled}
          onTap={props.onTapCompanion}
        />
      );
    case 'PlaceCompare':
      return (
        <PlaceComparePart
          surface={props.surface}
          part={part}
          ctx={props.ctx}
          disabled={disabled}
          onAdd={props.onAdd}
          onPressDetail={props.onPressDetail}
        />
      );
    case 'PlanPreview':
      return <PlanPreviewPart values={props.values} />;
    case 'AskDami':
      return (
        <AskDamiPart
          question={part.question}
          disabled={disabled}
          onAsk={() => props.onAsk(part.userMessage)}
        />
      );
    case 'PrimaryButton':
      return <PrimaryButtonPart disabled={disabled} onPress={props.onPlan} />;
  }
}
