import type { ReactNode } from 'react';
import { Text, View } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import {
  TIMELINE_COLUMN_GAP,
  TIMELINE_RAIL_WIDTH,
  TIMELINE_TIME_WIDTH,
} from '../../constants/timelineTheme';
import { FONT } from '../../constants/typography';

// 세로 타임라인 한 줄: 시각 | 레일(점·번호·선) | 본문. 바구니 예상 시간표와 일정 결과가 같이 쓴다.
// 레일 선은 줄마다 따로 그려서 위·아래로 이어 붙인다 — 첫 줄은 표식 아래로만, 끝 줄은 위로만 잇는다.

// 'top' 정렬일 때 번호 표식의 위쪽 여백과 크기(시안 .stop .tl-rail padding-top: 20px, .tl-num 22px).
const TOP_MARKER_OFFSET = 20;
const NUMBER_SIZE = 22;
const TOP_MARKER_CENTER = TOP_MARKER_OFFSET + NUMBER_SIZE / 2;
// 표식 둘레 흰 고리(시안 box-shadow: 0 0 0 3px #fff). 선이 표식 밑으로 비치지 않게 한다.
const RING = 3;
const RAIL_LINE_WIDTH = 1.5;

interface TimelineRowProps {
  time?: string | null;
  timeTone?: 'strong' | 'muted';
  marker?: ReactNode;
  // center: 표식·시각을 줄 가운데에. top: 본문이 펼쳐져도 첫 줄 높이에 고정(장소 줄).
  align?: 'center' | 'top';
  railAbove: boolean;
  railBelow: boolean;
  minHeight?: number;
  children?: ReactNode;
}

const Row = styled(View)`
  flex-direction: row;
  gap: ${TIMELINE_COLUMN_GAP}px;
`;

const TimeColumn = styled(View)`
  width: ${TIMELINE_TIME_WIDTH}px;
`;

const TimeLabel = styled(Text)<{ $muted: boolean }>`
  font-family: ${({ $muted }) => ($muted ? FONT.medium : FONT.semibold)};
  font-size: 13px;
  line-height: 18px;
  text-align: right;
  color: ${({ $muted }) => ($muted ? COLORS.ink500 : COLORS.ink900)};
`;

const RailColumn = styled(View)`
  width: ${TIMELINE_RAIL_WIDTH}px;
  align-items: center;
`;

const RailLine = styled(View)`
  position: absolute;
  left: ${TIMELINE_RAIL_WIDTH / 2 - RAIL_LINE_WIDTH / 2}px;
  width: ${RAIL_LINE_WIDTH}px;
  background-color: ${COLORS.coral500};
`;

const Body = styled(View)`
  flex: 1;
  min-width: 0;
`;

function railLineStyle(align: 'center' | 'top', above: boolean, below: boolean) {
  if (align === 'center') {
    return { top: above ? 0 : '50%', bottom: below ? 0 : '50%' } as const;
  }
  if (above && below) return { top: 0, bottom: 0 };
  if (above) return { top: 0, height: TOP_MARKER_CENTER };
  return { top: TOP_MARKER_CENTER, bottom: 0 };
}

export function TimelineRow({
  time,
  timeTone = 'strong',
  marker,
  align = 'center',
  railAbove,
  railBelow,
  minHeight,
  children,
}: TimelineRowProps) {
  const isTop = align === 'top';
  return (
    <Row style={minHeight != null ? { minHeight } : undefined}>
      <TimeColumn
        style={isTop ? { paddingTop: TOP_MARKER_CENTER - 9 } : { justifyContent: 'center' }}
      >
        {time ? (
          <TimeLabel
            $muted={timeTone === 'muted'}
            numberOfLines={1}
            style={{ fontVariant: ['tabular-nums'] }}
          >
            {time}
          </TimeLabel>
        ) : null}
      </TimeColumn>
      <RailColumn style={isTop ? { paddingTop: TOP_MARKER_OFFSET } : { justifyContent: 'center' }}>
        {(railAbove || railBelow) && (
          <RailLine style={railLineStyle(align, railAbove, railBelow)} />
        )}
        {marker}
      </RailColumn>
      <Body style={isTop ? undefined : { justifyContent: 'center' }}>{children}</Body>
    </Row>
  );
}

const Ring = styled(View)`
  padding: ${RING}px;
  margin: -${RING}px;
  border-radius: 100px;
  background-color: ${COLORS.white};
`;

const NumberCircle = styled(View)<{ $tone: 'outline' | 'filled' | 'brand' }>`
  width: ${NUMBER_SIZE}px;
  height: ${NUMBER_SIZE}px;
  border-radius: ${NUMBER_SIZE / 2}px;
  align-items: center;
  justify-content: center;
  border-width: 1.5px;
  border-color: ${({ $tone }) =>
    $tone === 'brand' ? COLORS.coral500 : $tone === 'filled' ? COLORS.coral600 : COLORS.black};
  background-color: ${({ $tone }) =>
    $tone === 'outline' ? COLORS.white : $tone === 'brand' ? COLORS.coral500 : COLORS.coral600};
`;

const NumberLabel = styled(Text)<{ $tone: 'outline' | 'filled' | 'brand' }>`
  font-family: ${FONT.bold};
  font-size: 11px;
  line-height: 14px;
  color: ${({ $tone }) => ($tone === 'outline' ? COLORS.black : COLORS.white)};
`;

// 장소 순번 표식. outline: 흰 바탕(기본), filled: 진한 코랄, brand: 브랜드색(꼭 가기).
export function TimelineNumber({
  value,
  tone,
}: {
  value: number;
  tone: 'outline' | 'filled' | 'brand';
}) {
  return (
    <Ring>
      <NumberCircle $tone={tone}>
        <NumberLabel $tone={tone}>{value}</NumberLabel>
      </NumberCircle>
    </Ring>
  );
}

const Dot = styled(View)<{ $hollow: boolean }>`
  width: 10px;
  height: 10px;
  border-radius: 5px;
  background-color: ${({ $hollow }) => ($hollow ? COLORS.white : COLORS.coral500)};
  border-width: ${({ $hollow }) => ($hollow ? 2 : 0)}px;
  border-color: ${COLORS.coral500};
`;

// 시작·끝 줄의 작은 점. hollow는 끝 줄(시안 .tl-row.end .tl-dot).
export function TimelineDot({ hollow = false }: { hollow?: boolean }) {
  return (
    <Ring>
      <Dot $hollow={hollow} />
    </Ring>
  );
}
