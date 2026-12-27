import type { ReactNode } from 'react';
import { Text, View } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import { HOME_THEME } from '../../constants/homeTheme';
import { FONT } from '../../constants/typography';
import { DamiAvatar } from './DamiAvatar';
import { Appear } from './Entrance';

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
  line-height: 18px;
  color: ${COLORS.ink900};
`;

const Role = styled(Text)`
  font-family: ${FONT.regular};
  font-size: 13px;
  line-height: 18px;
  color: ${COLORS.ink500};
`;

// 사용자 말풍선과 짝: 왼쪽 정렬, 연회색, 머리(아바타) 쪽 모서리만 뾰족하다.
const BubbleSlot = styled(Appear)`
  align-self: flex-start;
  max-width: 85%;
`;

const Bubble = styled(View)`
  padding: 11px 16px;
  border-radius: 20px;
  border-top-left-radius: 6px;
  background-color: ${HOME_THEME.damiBubbleBg};
`;

const Body = styled(Text)`
  font-family: ${FONT.regular};
  font-size: 15px;
  line-height: 22px;
  color: ${COLORS.ink900};
`;

const Typing = styled(Bubble)`
  flex-direction: row;
  gap: 5px;
  padding: 15px 18px;
`;

const TypingDot = styled(View)`
  width: 7px;
  height: 7px;
  border-radius: 4px;
  background-color: ${HOME_THEME.typingDot};
`;

export function DamiBubble({ mood, text, children }: DamiBubbleProps) {
  return (
    <Wrap>
      <Appear name="face" withNext inPlace="stay">
        <Head>
          <DamiAvatar mood={mood} />
          <Name>담이</Name>
          <Role>AI 여행 길잡이</Role>
        </Head>
      </Appear>
      <BubbleSlot name="bubble" inPlace="fade">
        {text === null ? (
          <Typing accessible accessibilityLabel="담이가 답변을 쓰고 있어요">
            <TypingDot />
            <TypingDot />
            <TypingDot />
          </Typing>
        ) : (
          <Bubble>
            <Body>{text}</Body>
          </Bubble>
        )}
      </BubbleSlot>
      {children}
    </Wrap>
  );
}
