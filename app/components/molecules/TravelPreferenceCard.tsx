import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import { COMPANIONS, STYLE_OPTIONS } from '../../constants/companions';
import {
  PROFILE_CARD_RADIUS,
  PROFILE_CARD_SHADOW,
  PROFILE_COLORS,
} from '../../constants/profileTheme';
import { REGIONS } from '../../constants/regions';
import { WORD_WRAP } from '../../constants/textWrap';
import { FONT } from '../../constants/typography';
import type { CompanionType, StylePreference } from '../../types/companion';
import { formatPreferenceSummary } from '../../utils/profileSummary';

interface TravelPreferenceCardProps {
  companion: CompanionType | null;
  stylePrefs: StylePreference[];
  selectedRegions: string[];
  onChangeCompanion: (companion: CompanionType) => void;
  onToggleStylePref: (pref: StylePreference) => void;
  onToggleRegion: (regionId: string) => void;
}

// 접히는 "여행 취향" 카드. 접혀 있으면 고른 값만 한 줄로, 펼치면 칩으로 바꿀 수 있다.
const Card = styled(View)`
  padding: 16px 14px;
  border-width: 1px;
  border-color: ${COLORS.lineCard};
  border-radius: ${PROFILE_CARD_RADIUS}px;
  background-color: ${COLORS.white};
`;

const Header = styled(TouchableOpacity)`
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 8px;
`;

const Title = styled(Text)`
  font-family: ${FONT.bold};
  font-size: 17px;
  line-height: 23px;
  letter-spacing: -0.2px;
  color: ${COLORS.ink900};
`;

const Summary = styled(Text).attrs(WORD_WRAP)`
  font-family: ${FONT.regular};
  font-size: 13px;
  line-height: 19px;
  color: ${COLORS.ink700};
`;

const Description = styled(Text).attrs(WORD_WRAP)`
  font-family: ${FONT.regular};
  font-size: 12px;
  line-height: 17px;
  color: ${COLORS.ink500};
`;

const FieldLabel = styled(Text)`
  margin: 16px 0 8px;
  font-family: ${FONT.medium};
  font-size: 13px;
  color: ${COLORS.ink700};
`;

const ChipRow = styled(View)`
  flex-direction: row;
  flex-wrap: wrap;
  gap: 8px;
`;

const Chip = styled(TouchableOpacity)<{ $active: boolean }>`
  height: 34px;
  padding: 0 14px;
  border-radius: 999px;
  border-width: 1px;
  justify-content: center;
  background-color: ${({ $active }) => ($active ? COLORS.coral500 : COLORS.white)};
  border-color: ${({ $active }) => ($active ? COLORS.coral500 : PROFILE_COLORS.chipBorder)};
`;

const ChipLabel = styled(Text)<{ $active: boolean }>`
  font-family: ${FONT.medium};
  font-size: 13px;
  color: ${({ $active }) => ($active ? COLORS.white : PROFILE_COLORS.chipText)};
`;

// 시안 크기(제목 줄 23px, 칩 34px)는 그대로 두고 누르는 영역만 44px 안팎으로 넓힌다.
// 칩은 줄 사이 간격(8px)의 절반까지만 넓혀 위아래 칩과 겹치지 않게 한다.
const HEADER_HIT_SLOP = { top: 12, bottom: 12 };
const CHIP_HIT_SLOP = { top: 4, bottom: 4 };

interface PreferenceChipProps {
  label: string;
  active: boolean;
  onPress: () => void;
}

function PreferenceChip({ label, active, onPress }: PreferenceChipProps) {
  return (
    <Chip
      $active={active}
      onPress={onPress}
      activeOpacity={0.8}
      hitSlop={CHIP_HIT_SLOP}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: active }}
    >
      <ChipLabel $active={active}>{label}</ChipLabel>
    </Chip>
  );
}

export function TravelPreferenceCard({
  companion,
  stylePrefs,
  selectedRegions,
  onChangeCompanion,
  onToggleStylePref,
  onToggleRegion,
}: TravelPreferenceCardProps) {
  const [expanded, setExpanded] = useState(false);

  return (
    <Card style={PROFILE_CARD_SHADOW}>
      <Header
        onPress={() => setExpanded((prev) => !prev)}
        activeOpacity={0.7}
        hitSlop={HEADER_HIT_SLOP}
        accessibilityRole="button"
        accessibilityLabel="여행 취향"
        accessibilityState={{ expanded }}
      >
        <Title>여행 취향</Title>
        <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={18} color={COLORS.ink500} />
      </Header>

      {expanded ? (
        <View>
          <Description>고른 취향은 장소 추천과 AI 일정에 반영돼요.</Description>

          <FieldLabel>누구와 함께 가나요</FieldLabel>
          <ChipRow>
            {COMPANIONS.map((option) => (
              <PreferenceChip
                key={option.id}
                label={option.label}
                active={companion === option.id}
                onPress={() => onChangeCompanion(option.id)}
              />
            ))}
          </ChipRow>

          <FieldLabel>여행 스타일</FieldLabel>
          <ChipRow>
            {STYLE_OPTIONS.map((option) => (
              <PreferenceChip
                key={option.id}
                label={option.label}
                active={stylePrefs.includes(option.id)}
                onPress={() => onToggleStylePref(option.id)}
              />
            ))}
          </ChipRow>

          <FieldLabel>선호 지역</FieldLabel>
          <ChipRow>
            {REGIONS.map((region) => (
              <PreferenceChip
                key={region.id}
                label={region.name}
                active={selectedRegions.includes(region.id)}
                onPress={() => onToggleRegion(region.id)}
              />
            ))}
          </ChipRow>
        </View>
      ) : (
        <Summary>{formatPreferenceSummary(companion, stylePrefs, selectedRegions)}</Summary>
      )}
    </Card>
  );
}
