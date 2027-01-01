import { useState } from 'react';
import { Text, View } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import { WORD_WRAP } from '../../constants/textWrap';
import { FONT } from '../../constants/typography';
import { reportSheet } from '../../services/reportSheet';
import type { ItineraryStop } from '../../types/itinerary';
import { ALREADY_REPORTED_ITINERARY, itineraryAiText } from '../../utils/reportContent';
import { ReportFlagButton } from '../dami/ReportFlagButton';

const Row = styled(View)`
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  margin: 2px 8px -10px 20px;
`;

const Label = styled(Text).attrs(WORD_WRAP)`
  flex-shrink: 1;
  font-family: ${FONT.regular};
  font-size: 13px;
  line-height: 18px;
  color: ${COLORS.ink500};
`;

// 저장했거나 공유받은 일정에서 AI가 쓴 설명임을 알리고 신고하게 한다. AI 글이 없으면 두지 않는다.
// hidden은 잠시 감출 때 쓴다. 떼었다 다시 붙이면 신고했다는 표시를 잊는다.
export function AiItineraryNotice({
  stops,
  hidden = false,
}: {
  stops: ItineraryStop[];
  hidden?: boolean;
}) {
  const [reported, setReported] = useState(false);
  const content = itineraryAiText(stops, []);
  if (hidden || content === '') return null;
  const handleReport = () => {
    if (reported) {
      reportSheet.notify(ALREADY_REPORTED_ITINERARY);
      return;
    }
    reportSheet.open({
      target: 'ITINERARY',
      content,
      question: null,
      onReported: () => setReported(true),
    });
  };
  return (
    <Row>
      <Label>AI가 짠 일정이에요. 설명이 사실과 다를 수 있어요.</Label>
      <ReportFlagButton
        label="이 일정 설명 신고하기"
        reportedLabel="신고한 일정 설명"
        reported={reported}
        onPress={handleReport}
      />
    </Row>
  );
}
