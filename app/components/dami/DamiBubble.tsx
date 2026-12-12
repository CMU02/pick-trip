import type { ReactNode } from 'react';
import { Text, View } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import { FONT } from '../../constants/typography';
import { DamiAvatar } from './DamiAvatar';

interface DamiBubbleProps {
  mood: string;
  // 없으면 답을 쓰는 중 표시(점 세 개)를 그린다.
  text: string | null;
  children?: ReactNode;
}

const Wrap = styled(View)`
  gap: 12px;
`;

const Head = styled(View)`
  flex-direction: row;
  align-items: center;
  gap: 8px;
`;

const Name = styled(Text)`
  font-family: ${FONT.semibold};
  font-size: 13px;
  color: ${COLORS.gray900};
`;

const Role = styled(Text)`
  font-family: ${FONT.regular};
  color: ${COLORS.gray400};
`;

const Body = styled(Text)`
  font-family: ${FONT.regular};
  font-size: 15px;
  line-height: 24px;
  color: ${COLORS.gray900};
`;

const Typing = styled(View)`
  flex-direction: row;
  gap: 5px;
  padding: 8px 2px;
`;

const TypingDot = styled(View)`
  width: 7px;
  height: 7px;
  border-radius: 4px;
  background-color: ${COLORS.gray300};
`;

export function DamiBubble({ mood, text, children }: DamiBubbleProps) {
  return (
    <Wrap>
      <Head>
        <DamiAvatar mood={mood} />
        <Name>
          담이 · <Role>AI 여행 길잡이</Role>
        </Name>
      </Head>
      {text === null ? (
        <Typing accessible accessibilityLabel="담이가 답변을 쓰고 있어요">
          <TypingDot />
          <TypingDot />
          <TypingDot />
        </Typing>
      ) : (
        <Body>{text}</Body>
      )}
      {children}
    </Wrap>
  );
}
