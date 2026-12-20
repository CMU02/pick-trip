import { ScrollView, Text } from 'react-native';
import styled from 'styled-components';
import { CATEGORIES } from '../../constants/categories';
import { COLORS } from '../../constants/colors';
import { CONTENT_THEME } from '../../constants/contentTheme';
import { SCREEN_SIDE_PADDING } from '../../constants/layout';
import { FONT } from '../../constants/typography';
import type { ContentCategory } from '../../types/content';
import { FeedbackPressable } from '../atoms/FeedbackPressable';

interface ExploreCategoryChipsProps {
  selected: ContentCategory | 'all';
  onSelect: (id: ContentCategory | 'all') => void;
}

// 칩(34pt) 위아래로 터치 여유를 주려고 스크롤 영역을 넓히고, 같은 만큼 음수 여백으로 되돌려
// 보이는 배치는 시안 그대로 둔다. 가로 ScrollView 밖의 hitSlop은 Android에서 잘리기 때문이다.
const TOUCH_EXTRA = 5;

// 시안 .chip: 아이콘 없는 글자 알약. 고른 칩만 브랜드색으로 채운다.
// AddPlaceScreen이 쓰는 CategoryFilter(아이콘 칩)는 그대로 두고 탐색 전용으로 따로 둔다.
const Chip = styled(FeedbackPressable)<{ $active: boolean }>`
  height: 34px;
  padding-horizontal: 14px;
  border-radius: 17px;
  border-width: 1px;
  align-items: center;
  justify-content: center;
  background-color: ${({ $active }) => ($active ? COLORS.coral500 : COLORS.white)};
  border-color: ${({ $active }) => ($active ? COLORS.coral500 : CONTENT_THEME.chipBorder)};
`;

const ChipLabel = styled(Text)<{ $active: boolean }>`
  font-family: ${FONT.medium};
  font-size: 13px;
  color: ${({ $active }) => ($active ? COLORS.white : CONTENT_THEME.chipText)};
`;

export function ExploreCategoryChips({ selected, onSelect }: ExploreCategoryChipsProps) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      // 검색 키보드가 열려 있어도 첫 탭에 칩이 눌리게 한다(키보드만 닫히지 않게).
      keyboardShouldPersistTaps="handled"
      style={{ marginVertical: -TOUCH_EXTRA }}
      contentContainerStyle={{
        paddingHorizontal: SCREEN_SIDE_PADDING,
        paddingVertical: TOUCH_EXTRA,
        gap: 6,
      }}
    >
      {CATEGORIES.map((category) => {
        const active = selected === category.id;
        return (
          <Chip
            key={category.id}
            $active={active}
            onPress={() => onSelect(category.id)}
            activeOpacity={0.8}
            hitSlop={{ top: TOUCH_EXTRA, bottom: TOUCH_EXTRA }}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
          >
            <ChipLabel $active={active}>{category.label}</ChipLabel>
          </Chip>
        );
      })}
    </ScrollView>
  );
}
