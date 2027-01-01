import { useEffect, useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import { WORD_WRAP } from '../../constants/textWrap';
import { FONT } from '../../constants/typography';
import type { DamiMood } from '../../types/dami';
import { SkeletonBox } from '../atoms/SkeletonBox';
import { DamiAvatar } from '../dami/DamiAvatar';

const FACE_SIZE = 88;
const SKELETON_DELAY_MS = 200;
const SKELETON_ROWS = ['first', 'second', 'third', 'fourth'];

const Center = styled(View)`
  align-items: center;
  padding: 96px 16px 0;
`;

const Title = styled(Text).attrs(WORD_WRAP)`
  margin-top: 16px;
  text-align: center;
  font-family: ${FONT.bold};
  font-size: 17px;
  line-height: 24px;
  color: ${COLORS.black};
`;

const Description = styled(Text).attrs(WORD_WRAP)`
  margin-top: 4px;
  text-align: center;
  font-family: ${FONT.regular};
  font-size: 14px;
  line-height: 21px;
  color: ${COLORS.gray500};
`;

const ActionButton = styled(TouchableOpacity)`
  min-height: 46px;
  margin-top: 20px;
  padding: 11px 20px;
  border-radius: 23px;
  align-items: center;
  justify-content: center;
  background-color: ${COLORS.coral600};
`;

const ActionLabel = styled(Text)`
  text-align: center;
  font-family: ${FONT.semibold};
  font-size: 14.5px;
  line-height: 20px;
  color: ${COLORS.white};
`;

interface TalkPlaceholderProps {
  mood: DamiMood;
  title: string;
  description: string;
  action: string;
  onPress: () => void;
}

// 목록에 보여 줄 대화가 없을 때(빈 목록·불러오기 실패)의 안내와 다음 할 일.
export function TalkPlaceholder({
  mood,
  title,
  description,
  action,
  onPress,
}: TalkPlaceholderProps) {
  return (
    <Center>
      <DamiAvatar mood={mood} size={FACE_SIZE} />
      <Title accessibilityRole="header">{title}</Title>
      <Description>{description}</Description>
      <ActionButton onPress={onPress} activeOpacity={0.8} accessibilityRole="button">
        <ActionLabel>{action}</ActionLabel>
      </ActionButton>
    </Center>
  );
}

const SkeletonRow = styled(View)`
  flex-direction: row;
  align-items: center;
  gap: 12px;
  padding-vertical: 10px;
`;

const SkeletonTexts = styled(View)`
  flex: 1;
  gap: 7px;
`;

// 휴대폰에서 읽는 목록이라 대개 바로 뜬다. 오래 걸릴 때만 자리를 보여 줘 깜빡이지 않게 한다.
export function TalkLoading() {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setShown(true), SKELETON_DELAY_MS);
    return () => clearTimeout(timer);
  }, []);
  if (!shown) return null;
  return (
    <View accessible accessibilityLabel="대화를 불러오는 중">
      {SKELETON_ROWS.map((key) => (
        <SkeletonRow key={key}>
          <SkeletonBox width={48} height={48} radius={12} />
          <SkeletonTexts>
            <SkeletonBox width="60%" height={14} radius={6} />
            <SkeletonBox width="40%" height={11} radius={6} />
          </SkeletonTexts>
        </SkeletonRow>
      ))}
    </View>
  );
}
