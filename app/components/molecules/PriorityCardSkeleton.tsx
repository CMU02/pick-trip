import { View } from 'react-native';
import styled from 'styled-components';
import {
  TIMELINE_COLUMN_GAP,
  TIMELINE_RAIL_WIDTH,
  TIMELINE_TIME_WIDTH,
} from '../../constants/timelineTheme';
import { SkeletonBox } from '../atoms/SkeletonBox';

// 바구니 예상 시간표의 장소 줄(시각 | 번호 | 사진·이름 | 빼기) 치수를 맞춘 로딩 자리표시자.
const Row = styled(View)`
  flex-direction: row;
  align-items: center;
  gap: ${TIMELINE_COLUMN_GAP}px;
  min-height: 62px;
  margin-bottom: 32px;
`;

const TimeColumn = styled(View)`
  width: ${TIMELINE_TIME_WIDTH}px;
  align-items: flex-end;
`;

const RailColumn = styled(View)`
  width: ${TIMELINE_RAIL_WIDTH}px;
  align-items: center;
`;

const Body = styled(View)`
  flex: 1;
  flex-direction: row;
  align-items: center;
  gap: 12px;
  padding-left: 6px;
`;

const Lines = styled(View)`
  flex: 1;
  gap: 6px;
`;

export function PriorityCardSkeleton() {
  return (
    <Row>
      <TimeColumn>
        <SkeletonBox width={36} height={13} radius={6} />
      </TimeColumn>
      <RailColumn>
        <SkeletonBox width={22} height={22} radius={11} />
      </RailColumn>
      <Body>
        <SkeletonBox width={50} height={50} radius={12} />
        <Lines>
          <SkeletonBox width="60%" height={15} radius={6} />
          <SkeletonBox width="40%" height={12} radius={6} />
        </Lines>
        <SkeletonBox width={34} height={34} radius={17} />
      </Body>
    </Row>
  );
}
