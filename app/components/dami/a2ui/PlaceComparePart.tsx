import { Ionicons } from '@expo/vector-icons';
import { Text, TouchableOpacity, View } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../../constants/colors';
import { FONT } from '../../../constants/typography';
import type { Content } from '../../../types/content';
import type { DamiPart, DamiSurface } from '../../../types/damiSurface';
import { ActionButton, ActionLabel } from '../damiButtons';
import { type CardContext, cardActionState } from '../damiCardRules';
import { PartPhoto } from './PartPhoto';
import { PartCaption, PartCard } from './partStyles';

interface PlaceComparePartProps {
  surface: DamiSurface;
  part: Extract<DamiPart, { kind: 'PlaceCompare' }>;
  ctx: CardContext;
  disabled: boolean;
  // 지난 답이라 바깥이 이미 흐리면 담기 버튼 자체 흐림을 끈다(damiButtons)
  dimmedByParent?: boolean;
  onAdd: (content: Content) => void;
  onPressDetail: (contentId: string) => void;
}

const PHOTO_HEIGHT = 84;

const Columns = styled(View)`
  flex-direction: row;
  gap: 10px;
`;

const Column = styled(View)`
  flex: 1;
  gap: 8px;
`;

const Detail = styled(TouchableOpacity)`
  gap: 8px;
`;

const NameRow = styled(View)`
  flex-direction: row;
  align-items: center;
  gap: 6px;
`;

const Name = styled(Text)`
  flex-shrink: 1;
  font-family: ${FONT.semibold};
  font-size: 14px;
  line-height: 20px;
  color: ${COLORS.ink900};
`;

const RecommendBadge = styled(View)`
  padding: 1px 6px;
  border-radius: 4px;
  background-color: ${COLORS.coral50};
`;

const RecommendLabel = styled(Text)`
  font-family: ${FONT.semibold};
  font-size: 11px;
  line-height: 16px;
  color: ${COLORS.coral500};
`;

const Fact = styled(Text)`
  font-family: ${FONT.regular};
  font-size: 12px;
  line-height: 18px;
  color: ${COLORS.ink700};
`;

// 열 아래에 담기 버튼을 맞춰 두려고 사실 줄 영역이 남은 높이를 채운다.
const Facts = styled(View)`
  flex: 1;
`;

const AddButton = styled(ActionButton)`
  height: 36px;
  flex-direction: row;
  align-items: center;
  justify-content: center;
  gap: 4px;
`;

const Reason = styled(Text)`
  font-family: ${FONT.regular};
  font-size: 13px;
  line-height: 19px;
  color: ${COLORS.ink700};
`;

// 두 곳 비교. 비교 줄은 서버가 데이터에서 만든 사실(compareFacts)만 그린다.
// 이름·사진은 막힌 상태에서도 상세를 열 수 있고, 담기 버튼만 막는다.
export function PlaceComparePart({
  surface,
  part,
  ctx,
  disabled,
  dimmedByParent = false,
  onAdd,
  onPressDetail,
}: PlaceComparePartProps) {
  const places = part.placeIds.map((id) => surface.places[id]);
  if (places.some((place) => !place)) return null;

  return (
    <PartCard>
      <PartCaption>두 곳 비교</PartCaption>
      <Columns>
        {places.map(({ content }) => {
          const { showAdd, added } = cardActionState(content, ctx);
          const recommended = part.recommendId === content.id;
          const facts = surface.compareFacts[content.id] ?? [];
          return (
            <Column key={content.id}>
              <Detail
                onPress={() => onPressDetail(content.id)}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel={recommended ? `${content.name}, 추천` : content.name}
                accessibilityHint="장소 상세를 열어요"
              >
                <PartPhoto uri={content.imageUrl} width="100%" height={PHOTO_HEIGHT} radius={12} />
                <NameRow>
                  <Name numberOfLines={1}>{content.name}</Name>
                  {recommended ? (
                    <RecommendBadge>
                      <RecommendLabel>추천</RecommendLabel>
                    </RecommendBadge>
                  ) : null}
                </NameRow>
              </Detail>
              <Facts>
                {facts.map((fact, index) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: 같은 사실 문장이 두 번 올 수 있고, 한 답의 사실 목록은 바뀌지 않는다
                  <Fact key={`${index}-${fact}`} numberOfLines={2}>
                    · {fact}
                  </Fact>
                ))}
              </Facts>
              {showAdd ? (
                <AddButton
                  $primary={added}
                  disabled={disabled}
                  $dimmedByParent={dimmedByParent}
                  onPress={() => onAdd(content)}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel={`${content.name} ${added ? '바구니에서 빼기' : '바구니에 담기'}`}
                  accessibilityState={{ selected: added, disabled }}
                >
                  {added ? <Ionicons name="checkmark" size={14} color={COLORS.white} /> : null}
                  <ActionLabel $primary={added}>{added ? '담았어요' : '담기'}</ActionLabel>
                </AddButton>
              ) : null}
            </Column>
          );
        })}
      </Columns>
      {part.reason ? <Reason>{part.reason}</Reason> : null}
    </PartCard>
  );
}
