import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ScrollView,
  type ScrollViewInstance,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import styled from 'styled-components';
import { CATEGORIES } from '../../constants/categories';
import { COLORS } from '../../constants/colors';
import { SCREEN_SIDE_PADDING } from '../../constants/layout';
import { WORD_WRAP } from '../../constants/textWrap';
import { FONT } from '../../constants/typography';
import type { Content } from '../../types/content';
import type { DamiStepName } from '../../types/dami';
import type { AnswerPlace } from '../../utils/mapAnswer';
import { DamiButton } from '../dami/DamiButton';
import { type CardContext, cardActionState, cardAddMode, GONE_TEXT } from '../dami/damiCardRules';
import { FLOATING_BUTTON_SHADOW } from '../dami/damiFloating';
import { Appear, RaisedView } from '../dami/Entrance';
import { cardWithNext } from '../dami/entranceRules';
import { PlaceNumber } from '../dami/PlaceNumber';
import { SWAP_LABEL } from '../dami/stepButtons';
import { carouselMove, carouselOffsets, isRegionChoice, nearestIndex } from './conversationRules';
import { MapAddButton } from './MapAddButton';
import { MapPlaceThumb } from './MapPlaceThumb';

interface MapPlaceCarouselProps {
  cards: AnswerPlace[];
  ctx: CardContext;
  // cardStepOf의 단계
  step: DamiStepName | null;
  disabled: boolean;
  // 접어 숨긴 동안에는 false
  visible: boolean;
  selectedId: string | null;
  // 카드를 넘겨 다른 장소가 가운데에 왔을 때, 넘겨 둔 카드가 고른 장소 없이 다시 보일 때
  onSelect: (contentId: string, source: 'swipe') => void;
  onToggle: (content: Content) => void;
  onSwap: (content: Content) => void;
  // 사진과 이름을 눌렀을 때
  onPeek: (contentId: string) => void;
}

const CARD_WIDTH = 276;
const CARD_GAP = 8;
const CARD_STEP = CARD_WIDTH + CARD_GAP;

// 옆 카드와 높이를 맞추도록 바깥 자리를 채운다. 바꾸기 버튼은 이름을 밀어내지 않게 아래 줄에 둔다($stacked).
const Card = styled(RaisedView)<{ $selected: boolean; $stacked: boolean }>`
  flex-grow: 1;
  min-height: 84px;
  border-radius: 18px;
  border-width: ${({ $selected }) => ($selected ? 2 : 1)}px;
  border-color: ${({ $selected }) => ($selected ? COLORS.coral500 : COLORS.line)};
  background-color: ${COLORS.white};
  padding: ${({ $selected }) => ($selected ? 10 : 11)}px;
  flex-direction: ${({ $stacked }) => ($stacked ? 'column' : 'row')};
  align-items: ${({ $stacked }) => ($stacked ? 'stretch' : 'center')};
  gap: 11px;
`;

const Detail = styled(TouchableOpacity)<{ $stacked: boolean }>`
  ${({ $stacked }) => ($stacked ? 'flex-grow: 1;' : 'flex: 1;')}
  flex-direction: row;
  align-items: center;
  gap: 11px;
`;

const Info = styled(View)`
  flex: 1;
`;

const Name = styled(Text)`
  font-family: ${FONT.semibold};
  font-size: 15px;
  line-height: 20px;
  color: ${COLORS.ink900};
`;

const Reason = styled(Text).attrs(WORD_WRAP)`
  margin-top: 2px;
  font-family: ${FONT.regular};
  font-size: 12.5px;
  line-height: 17px;
  color: ${COLORS.ink700};
`;

// 답의 장소를 옆으로 넘기는 번호 카드. 번호는 지도 핀과 같고, 가운데에 온 카드의 핀이 커진다.
// 화면 양 끝까지 넘겨지므로 옆 여백 없이 둔다.
export function MapPlaceCarousel({
  cards,
  ctx,
  step,
  disabled,
  visible,
  selectedId,
  onSelect,
  onToggle,
  onSwap,
  onPeek,
}: MapPlaceCarouselProps) {
  const scrollRef = useRef<ScrollViewInstance>(null);
  const { width: windowWidth } = useWindowDimensions();
  const [laidOut, setLaidOut] = useState(false);
  // 가운데에 와 있는(또는 옮겨 가는) 카드. 핀을 눌러 옮길 때 먼저 바꿔 두면, 스크롤이 끝났다는 신호가
  // 같은 카드를 가리켜 선택을 다시 올리지 않는다. 신호가 안 와도 다음 넘김이 막히지 않는다.
  const frontRef = useRef(0);

  const single = cards.length === 1;
  const cardWidth = single ? windowWidth - SCREEN_SIDE_PADDING * 2 : CARD_WIDTH;
  // 가운데에 온 카드의 양옆 여백. 마지막 카드도 가운데까지 넘어오도록 끝에도 같은 폭을 둔다.
  const sideRoom = Math.max(SCREEN_SIDE_PADDING, (windowWidth - cardWidth) / 2);
  const offsets = useMemo(
    () => carouselOffsets(cards.length, CARD_STEP, sideRoom - SCREEN_SIDE_PADDING),
    [cards.length, sideRoom],
  );

  const shown = visible && laidOut;
  const wasShown = useRef(false);

  useEffect(() => {
    // 자리를 잡기 전이거나 접혀 있으면 스크롤이 먹지 않는다. 보이게 됐을 때 고른 카드로 바로 맞춘다.
    if (!shown) {
      wasShown.current = false;
      return;
    }
    const justShown = !wasShown.current;
    wasShown.current = true;
    const selected = cards.findIndex((card) => card.content.id === selectedId);
    const { index, scroll, reselect } = carouselMove(selected, frontRef.current, justShown);
    if (!scroll) return;
    frontRef.current = index;
    scrollRef.current?.scrollTo({ x: offsets[index] ?? 0, animated: !justShown });
    if (reselect && cards[index]) onSelect(cards[index].content.id, 'swipe');
  }, [shown, cards, selectedId, offsets, onSelect]);

  const settle = (offsetX: number) => {
    const index = nearestIndex(offsets, offsetX);
    if (index < 0 || index === frontRef.current) return;
    frontRef.current = index;
    onSelect(cards[index].content.id, 'swipe');
  };

  const canAdd = !isRegionChoice(cards, ctx);

  return (
    <ScrollView
      ref={scrollRef}
      horizontal
      scrollEnabled={!single}
      showsHorizontalScrollIndicator={false}
      snapToOffsets={offsets}
      decelerationRate="fast"
      disableIntervalMomentum
      keyboardShouldPersistTaps="handled"
      accessibilityLabel="담이가 추천한 장소"
      // 카드 그림자가 위아래에서 잘리지 않게 한다.
      style={{ flexGrow: 0, overflow: 'visible' }}
      onLayout={(event) => setLaidOut(event.nativeEvent.layout.width > 0)}
      onMomentumScrollEnd={(event) => settle(event.nativeEvent.contentOffset.x)}
      // iOS에서 제자리에 딱 맞게 놓으면 관성 스크롤이 없어 위 신호가 오지 않는다.
      onScrollEndDrag={(event) => {
        const target = event.nativeEvent.targetContentOffset;
        if (target) settle(target.x);
      }}
      contentContainerStyle={{
        gap: CARD_GAP,
        paddingLeft: SCREEN_SIDE_PADDING,
        paddingRight: sideRoom,
      }}
    >
      {cards.map(({ content, reason, number }, index) => {
        const { showAdd, added, gone } = cardActionState(content, ctx);
        const addMode = cardAddMode(step, { showAdd: showAdd && canAdd, added });
        const stacked = addMode === 'swap';
        const selected = content.id === selectedId;
        const category = CATEGORIES.find((c) => c.id === content.category);
        const known =
          number === null ? '위치를 몰라 지도에는 없어요' : reason || category?.label || '';
        const detail = gone ? GONE_TEXT : known;
        return (
          <Appear
            key={content.id}
            name={`place-${content.id}`}
            withNext={cardWithNext(index, cards.length)}
            style={{ width: cardWidth }}
          >
            <Card $selected={selected} $stacked={stacked} shadow={FLOATING_BUTTON_SHADOW}>
              <Detail
                $stacked={stacked}
                onPress={() => onPeek(content.id)}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel={[number && `${number}번`, content.name, detail]
                  .filter(Boolean)
                  .join(', ')}
                accessibilityHint="간단 정보를 보여요"
                accessibilityState={{ selected }}
              >
                <View>
                  <MapPlaceThumb content={content} size={60} radius={12} />
                  {number ? <PlaceNumber number={number} /> : null}
                </View>
                <Info>
                  <Name numberOfLines={1}>{content.name}</Name>
                  {detail ? <Reason numberOfLines={2}>{detail}</Reason> : null}
                </Info>
              </Detail>
              {addMode === 'swap' && (
                <DamiButton
                  label={SWAP_LABEL}
                  accessibilityLabel={`${content.name} ${SWAP_LABEL}`}
                  disabled={disabled}
                  onPress={() => onSwap(content)}
                />
              )}
              {addMode === 'add' && (
                <MapAddButton
                  name={content.name}
                  added={added}
                  disabled={disabled}
                  onPress={() => onToggle(content)}
                />
              )}
            </Card>
          </Appear>
        );
      })}
    </ScrollView>
  );
}
