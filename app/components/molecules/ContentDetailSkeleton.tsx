import { View } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import { SCREEN_SIDE_PADDING } from '../../constants/layout';
import { SkeletonBox } from '../atoms/SkeletonBox';

interface ContentDetailSkeletonProps {
  heroHeight: number;
  sheetOverlap: number;
}

// ContentDetailScreen의 실제 레이아웃(사진 + 위로 겹친 둥근 시트)과 치수를 맞춘 로딩 자리표시자.
const Sheet = styled(View)<{ $overlap: number }>`
  margin-top: -${({ $overlap }) => $overlap}px;
  border-top-left-radius: 28px;
  border-top-right-radius: 28px;
  background-color: ${COLORS.white};
  padding: 22px ${SCREEN_SIDE_PADDING}px 0;
`;

const ChipRow = styled(View)`
  flex-direction: row;
  gap: 6px;
  margin-bottom: 12px;
`;

const InfoGrid = styled(View)`
  flex-direction: row;
  gap: 8px;
  margin-top: 26px;
`;

export function ContentDetailSkeleton({ heroHeight, sheetOverlap }: ContentDetailSkeletonProps) {
  return (
    <View>
      <SkeletonBox width="100%" height={heroHeight} radius={0} />
      <Sheet $overlap={sheetOverlap}>
        <ChipRow>
          <SkeletonBox width={52} height={30} radius={15} />
          <SkeletonBox width={44} height={30} radius={15} />
        </ChipRow>
        <SkeletonBox width="60%" height={26} radius={6} style={{ marginBottom: 8 }} />
        <SkeletonBox width="35%" height={13} radius={6} style={{ marginBottom: 16 }} />
        <SkeletonBox width="100%" height={14} radius={6} style={{ marginBottom: 6 }} />
        <SkeletonBox width="85%" height={14} radius={6} />
        <InfoGrid>
          <SkeletonBox width="48%" height={76} radius={14} />
          <SkeletonBox width="48%" height={76} radius={14} />
        </InfoGrid>
      </Sheet>
    </View>
  );
}
