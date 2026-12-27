import { Ionicons } from '@expo/vector-icons';
import { Platform, Text, TouchableOpacity, View } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import { APP_BAR_HEIGHT, SCREEN_SIDE_PADDING } from '../../constants/layout';
import { FONT } from '../../constants/typography';
import { LIQUID_GLASS } from '../../services/liquidGlass';
import { HeadPillButton, NewTalkButton } from '../dami/TalkHeadButtons';

const Bar = styled(View)`
  height: ${APP_BAR_HEIGHT}px;
  flex-direction: row;
  align-items: center;
  gap: 8px;
  padding-horizontal: ${SCREEN_SIDE_PADDING}px;
  background-color: ${LIQUID_GLASS ? 'transparent' : COLORS.white};
`;

const BackButton = styled(TouchableOpacity)`
  width: 40px;
  height: 44px;
  margin: 0 -6px 0 -10px;
  align-items: center;
  justify-content: center;
`;

const TitleBox = styled(View)`
  flex: 1;
`;

const Title = styled(Text)`
  font-family: ${FONT.bold};
  font-size: 17px;
  line-height: 24px;
  letter-spacing: -0.2px;
  color: ${COLORS.black};
`;

// 제목 '대화'까지 눌러도 목록으로 돌아가게 넓힌다. 제목은 누름을 받지 않는다.
const BACK_SLOP = { left: 4, right: 40 } as const;

interface TalkHeadProps {
  // 담이가 답하는 중
  waiting: boolean;
  onBack: () => void;
  onStartNew: () => void;
  onShowMap: () => void;
}

// 대화 하나를 볼 때의 머리.
export function TalkHead({ waiting, onBack, onStartNew, onShowMap }: TalkHeadProps) {
  return (
    <Bar pointerEvents={LIQUID_GLASS ? 'box-none' : undefined}>
      <BackButton
        onPress={onBack}
        activeOpacity={0.6}
        hitSlop={BACK_SLOP}
        accessibilityRole="button"
        accessibilityLabel="대화 목록으로"
      >
        <Ionicons
          name={Platform.OS === 'android' ? 'arrow-back' : 'chevron-back'}
          size={22}
          color={COLORS.black}
        />
      </BackButton>
      <TitleBox pointerEvents="none">
        <Title accessibilityRole="header" numberOfLines={1}>
          대화
        </Title>
      </TitleBox>
      <NewTalkButton waiting={waiting} onPress={onStartNew} />
      <HeadPillButton label="지도 보기" icon="location-outline" onPress={onShowMap} />
    </Bar>
  );
}
