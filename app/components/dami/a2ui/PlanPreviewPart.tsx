import { Text, View } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../../constants/colors';
import { FONT } from '../../../constants/typography';
import type { DamiSurfaceValues } from '../../../types/damiSurface';
import { useDamiFloating } from '../damiFloating';
import { PartPhoto } from './PartPhoto';
import { PartCard, PartHint, PartTitle, usePartSubColor } from './partStyles';
import { planPreviewLines, stayLabel } from './surfaceRules';

interface PlanPreviewPartProps {
  values: DamiSurfaceValues;
}

const Stops = styled(View)`
  gap: 10px;
`;

const Stop = styled(View)`
  flex-direction: row;
  align-items: center;
  gap: 10px;
`;

const StopName = styled(Text)`
  flex: 1;
  font-family: ${FONT.medium};
  font-size: 14px;
  line-height: 20px;
  color: ${COLORS.ink900};
`;

const StopStay = styled(Text)`
  font-family: ${FONT.regular};
  font-size: 12px;
  line-height: 17px;
`;

// 일정 미리보기. 시각 없이 날짜·동행·이동수단 한 줄과 바구니 장소(바구니 순서)만 보여 준다.
// 바구니 밖 장소나 시각은 만들지 않는다 — 정확한 시간은 일정을 만들어야 나온다.
export function PlanPreviewPart({ values }: PlanPreviewPartProps) {
  const floating = useDamiFloating();
  const subColor = usePartSubColor();
  const { date, conditions } = planPreviewLines(values);
  return (
    <PartCard>
      {floating ? (
        <View>
          <PartTitle>{date}</PartTitle>
          {conditions ? <PartHint>{conditions}</PartHint> : null}
        </View>
      ) : (
        <PartTitle>{[date, conditions].filter(Boolean).join(' · ')}</PartTitle>
      )}
      {values.basket.length > 0 ? (
        <Stops>
          {values.basket.map((item) => {
            const stay = stayLabel(item.desiredStayMinutes);
            return (
              <Stop key={item.contentId}>
                <PartPhoto uri={item.thumbnailUrl} width={40} height={40} radius={10} />
                <StopName numberOfLines={1}>{item.title}</StopName>
                {stay ? <StopStay style={{ color: subColor }}>{stay}</StopStay> : null}
              </Stop>
            );
          })}
        </Stops>
      ) : null}
      <PartHint>시간표는 일정을 만들면 나와요</PartHint>
    </PartCard>
  );
}
