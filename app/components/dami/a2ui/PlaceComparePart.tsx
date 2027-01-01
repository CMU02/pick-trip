import { Ionicons } from '@expo/vector-icons';
import { Text, TouchableOpacity, View } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../../constants/colors';
import { WORD_WRAP } from '../../../constants/textWrap';
import { FONT } from '../../../constants/typography';
import type { Content } from '../../../types/content';
import type { DamiPart, DamiSurface } from '../../../types/damiSurface';
import { ActionButton, ActionLabel } from '../damiButtons';
import { type CardContext, cardActionState, GONE_TEXT } from '../damiCardRules';
import { useDamiFloating } from '../damiFloating';
import { PlaceNumber } from '../PlaceNumber';
import { PartPhoto } from './PartPhoto';
import { PartCaption, PartCard } from './partStyles';

interface PlaceComparePartProps {
  surface: DamiSurface;
  part: Extract<DamiPart, { kind: 'PlaceCompare' }>;
  ctx: CardContext;
  disabled: boolean;
  // 지난 답이라 바깥이 이미 흐리면 담기 버튼 자체 흐림을 끈다(damiButtons)
  dimmedByParent?: boolean;
  // 지도 핀 번호. 있으면 사진에 같은 번호를 붙인다.
  placeNumbers?: ReadonlyMap<string, number>;
  onAdd: (content: Content) => void;
  onPressDetail: (contentId: string) => void;
  // 사진과 이름을 누르면 무엇이 열리는지. 지도에서는 상세가 아니라 간단 정보다.
  detailHint?: string;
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

const Fact = styled(Text).attrs(WORD_WRAP)`
  font-family: ${FONT.regular};
  font-size: 12px;
  line-height: 18px;
  color: ${COLORS.ink700};
`;

// 열 아래에 담기 버튼을 맞춰 두려고 사실 줄 영역이 남은 높이를 채운다.
// flex: 1은 기준 높이가 0이라 줄이 접혀 보이지 않는다.
const Facts = styled(View)`
  flex-grow: 1;
`;

const AddButton = styled(ActionButton)`
  height: 36px;
  flex-direction: row;
  align-items: center;
  justify-content: center;
  gap: 4px;
`;

const Reason = styled(Text).attrs(WORD_WRAP)`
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
  placeNumbers,
  onAdd,
  onPressDetail,
  detailHint = '장소 상세를 열어요',
}: PlaceComparePartProps) {
  const floating = useDamiFloating();
  const places = part.placeIds.map((id) => surface.places[id]);
  if (places.some((place) => !place)) return null;

  return (
    <PartCard>
      {floating ? null : <PartCaption>두 곳 비교</PartCaption>}
      <Columns>
        {places.map(({ content }) => {
          const { showAdd, added, gone } = cardActionState(content, ctx);
          const recommended = part.recommendId === content.id;
          const number = placeNumbers?.get(content.id);
          // 채팅에서는 담은 곳을, 지도 위에서는 권하는 곳의 담기를 강조한다.
          const primary = floating ? recommended && !added : added;
          const label = [number && `${number}번`, content.name].filter(Boolean).join(' ');
          const facts = gone ? [GONE_TEXT] : (surface.compareFacts[content.id] ?? []);
          return (
            <Column key={content.id}>
              <Detail
                onPress={() => onPressDetail(content.id)}
                disabled={gone}
                activeOpacity={0.8}
                accessibilityRole={gone ? undefined : 'button'}
                accessibilityLabel={recommended ? `${label}, 추천` : label}
                accessibilityHint={gone ? undefined : detailHint}
              >
                <PartPhoto
                  uri={content.imageUrl}
                  category={content.category}
                  width="100%"
                  height={PHOTO_HEIGHT}
                  radius={12}
                />
                {number ? <PlaceNumber number={number} inside={floating} /> : null}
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
                    {floating ? fact : `· ${fact}`}
                  </Fact>
                ))}
              </Facts>
              {showAdd ? (
                <AddButton
                  $primary={primary}
                  disabled={disabled}
                  $dimmedByParent={dimmedByParent}
                  style={floating && { height: 'auto', minHeight: 36, paddingVertical: 6 }}
                  hitSlop={4}
                  onPress={() => onAdd(content)}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel={`${content.name} ${added ? '바구니에서 빼기' : '바구니에 담기'}`}
                  accessibilityState={{ selected: added, disabled }}
                >
                  {added ? (
                    <Ionicons
                      name="checkmark"
                      size={14}
                      color={primary ? COLORS.white : COLORS.ink900}
                    />
                  ) : null}
                  <ActionLabel $primary={primary}>{added ? '담았어요' : '담기'}</ActionLabel>
                </AddButton>
              ) : null}
            </Column>
          );
        })}
      </Columns>
      {/* 지도 위에서는 담이 말풍선이 권하는 까닭을 말한다. */}
      {part.reason && !floating ? <Reason>{part.reason}</Reason> : null}
    </PartCard>
  );
}
