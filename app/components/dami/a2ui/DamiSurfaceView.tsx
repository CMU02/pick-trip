import type { ReactNode } from 'react';
import { View } from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';
import styled from 'styled-components';
import type { CompanionType } from '../../../types/companion';
import type { Content } from '../../../types/content';
import type { DamiPart, DamiSurface, DamiSurfaceValues } from '../../../types/damiSurface';
import type { CardContext } from '../damiCardRules';
import { useDamiFloating } from '../damiFloating';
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
  // 지도 핀 번호(contentId → 번호). 지도 패널에서만 준다.
  placeNumbers?: ReadonlyMap<string, number>;
  // 장소카드 자리는 채팅의 장소 블록을 그대로 쓴다. 지난 답의 흐림은 이 화면이 바깥에서 주므로
  // 그리는 쪽(DamiChat)이 지난 답이면 장소 블록 버튼 자체 흐림을 끈다.
  renderPlaceCard: (part: PlaceCardPart, disabled: boolean) => ReactNode;
  onApplyDate: (startDate: string, nights: number) => void;
  // 달력에서 떠나는 날만 고른 동안의 날짜(DatePickerPart)
  onDateDraft?: (startDate: string | null) => void;
  onTapCompanion: (companion: CompanionType) => void;
  onAdd: (content: Content) => void;
  onAsk: (userMessage: string) => void;
  onPlan: () => void;
  onPressDetail: (contentId: string) => void;
  detailHint?: string;
}

const PART_STAGGER_MS = 60;

// 부품 순번별 등장 효과. 렌더마다 새로 만들지 않게 순번마다 한 번만 만들어 둔다.
const partEnterings: ReturnType<typeof FadeInDown.delay>[] = [];
const partEntering = (index: number) => {
  partEnterings[index] ??= FadeInDown.delay(index * PART_STAGGER_MS);
  return partEnterings[index];
};

// 지난 답의 부품은 흐리게 둔다. 흐림은 등장 효과가 붙은 View가 아니라 바깥에 줘서
// 등장 애니메이션이 끝날 때 투명도가 덮어써지지 않게 한다. 지난 답에서는 이 흐림 한 번만
// 주고 버튼 자체 흐림(dimmedByParent)은 끈다. 겹치면 고른 칩까지 읽기 어려울 만큼 흐려진다.
const Parts = styled(View)<{ $inactive: boolean; $floating: boolean }>`
  gap: ${({ $floating }) => ($floating ? 10 : 12)}px;
  opacity: ${({ $inactive }) => ($inactive ? 0.5 : 1)};
`;

// 담이가 고른 부품을 순서대로 그린다. 지난 답이거나 기다리는 중이면 조작 버튼만 막고,
// 상세 보기는 열어 둔다(그래서 pointerEvents로 통째로 막지 않는다).
export function DamiSurfaceView(props: DamiSurfaceViewProps) {
  const { surface, active, pending, animate } = props;
  const reduceMotion = useReducedMotion();
  const floating = useDamiFloating();
  const disabled = !active || pending;
  const entering = animate && !reduceMotion;

  return (
    <Parts $inactive={!active} $floating={floating} pointerEvents="box-none">
      {surface.parts.map((part, index) => {
        const content = renderPart(part, disabled, !active, props);
        // 감싸는 View 종류가 바뀌면 부품이 다시 마운트돼(달력 달·임시 시작일 등 상태가 날아간다)
        // 늘 Animated.View로 감싸고 등장 효과만 붙였다 뗀다.
        return (
          <Animated.View
            key={part.id}
            entering={entering ? partEntering(index) : undefined}
            pointerEvents="box-none"
          >
            {content}
          </Animated.View>
        );
      })}
    </Parts>
  );
}

function renderPart(
  part: DamiPart,
  disabled: boolean,
  dimmedByParent: boolean,
  props: DamiSurfaceViewProps,
): ReactNode {
  switch (part.kind) {
    case 'PlaceCard':
      return props.renderPlaceCard(part, disabled);
    case 'DatePicker':
      return (
        <DatePickerPart
          values={props.values}
          today={props.today}
          disabled={disabled}
          dimmedByParent={dimmedByParent}
          onApply={props.onApplyDate}
          onDraftChange={props.onDateDraft}
        />
      );
    case 'CompanionPicker':
      return (
        <CompanionPickerPart
          value={props.values.companion}
          options={part.options}
          disabled={disabled}
          dimmedByParent={dimmedByParent}
          onTap={props.onTapCompanion}
        />
      );
    case 'PlaceCompare':
      return (
        <PlaceComparePart
          surface={props.surface}
          part={part}
          placeNumbers={props.placeNumbers}
          ctx={props.ctx}
          disabled={disabled}
          dimmedByParent={dimmedByParent}
          onAdd={props.onAdd}
          onPressDetail={props.onPressDetail}
          detailHint={props.detailHint}
        />
      );
    case 'PlanPreview':
      return <PlanPreviewPart values={props.values} />;
    case 'AskDami':
      return (
        <AskDamiPart
          question={part.question}
          disabled={disabled}
          dimmedByParent={dimmedByParent}
          onAsk={() => props.onAsk(part.userMessage)}
        />
      );
    case 'PrimaryButton':
      return (
        <PrimaryButtonPart
          disabled={disabled}
          dimmedByParent={dimmedByParent}
          onPress={props.onPlan}
        />
      );
  }
}
