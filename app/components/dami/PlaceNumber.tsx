import { Text, View } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import { FONT } from '../../constants/typography';

// 지도 핀과 같은 번호. 사진 왼쪽 위 모서리에 걸친다. 읽는 이름은 감싸는 카드가 번호까지 말한다.
const Badge = styled(View)<{ $inside: boolean }>`
  position: absolute;
  left: ${({ $inside }) => ($inside ? 7 : -5)}px;
  top: ${({ $inside }) => ($inside ? 7 : -5)}px;
  min-width: 22px;
  height: 22px;
  padding: 0 4px;
  border-radius: 11px;
  border-width: 2px;
  border-color: ${COLORS.white};
  background-color: ${COLORS.coral500};
  align-items: center;
  justify-content: center;
`;

const Label = styled(Text)`
  font-family: ${FONT.bold};
  font-size: 11px;
  line-height: 14px;
  color: ${COLORS.white};
`;

// inside면 모서리에 걸치지 않고 사진 안에 둔다(큰 사진).
export function PlaceNumber({ number, inside = false }: { number: number; inside?: boolean }) {
  return (
    <Badge $inside={inside}>
      <Label allowFontScaling={false}>{number}</Label>
    </Badge>
  );
}
