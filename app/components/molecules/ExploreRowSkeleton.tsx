import { View } from 'react-native';
import styled from 'styled-components';
import { SCREEN_SIDE_PADDING } from '../../constants/layout';
import { SkeletonBox } from '../atoms/SkeletonBox';

// ExploreContentRow와 같은 치수의 로딩 자리표시자.
const Row = styled(View)`
  flex-direction: row;
  align-items: center;
  gap: 12px;
  min-height: 58px;
  padding-horizontal: ${SCREEN_SIDE_PADDING}px;
`;

const TextColumn = styled(View)`
  flex: 1;
  gap: 6px;
`;

export function ExploreRowSkeleton() {
  return (
    <Row>
      <SkeletonBox width={50} height={50} radius={12} />
      <TextColumn>
        <SkeletonBox width="55%" height={15} radius={6} />
        <SkeletonBox width="40%" height={12} radius={6} />
      </TextColumn>
      <SkeletonBox width={34} height={34} radius={17} />
    </Row>
  );
}
