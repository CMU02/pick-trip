import { Text, View } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../../constants/colors';
import { FONT } from '../../../constants/typography';
import { DamiAvatar } from '../DamiAvatar';
import { SkeletonBox } from './SkeletonBox';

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

const Lines = styled(View)`
  gap: 8px;
`;

// 담이 답을 기다리는 동안의 공통 스켈레톤(시안 A′). 답은 한 번에 오므로 어떤 부품이 올지
// 몰라, 담이 머리 아래에 말풍선 줄 두 개와 카드 상자 하나로 자리만 잡아 둔다.
export function DamiReplySkeleton() {
  return (
    <Wrap accessible accessibilityLabel="담이가 답변을 쓰고 있어요">
      <Head>
        <DamiAvatar mood="thinking" />
        <Name>담이</Name>
        <Role>AI 여행 길잡이</Role>
      </Head>
      <Lines>
        <SkeletonBox width="72%" height={16} radius={8} />
        <SkeletonBox width="48%" height={16} radius={8} />
      </Lines>
      <SkeletonBox width="100%" height={120} radius={18} />
    </Wrap>
  );
}
