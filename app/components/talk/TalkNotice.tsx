import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { Text, View } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import { WORD_WRAP } from '../../constants/textWrap';
import { FONT } from '../../constants/typography';
import type { IoniconName } from '../../types/icon';

const Band = styled(View)`
  flex-direction: row;
  align-items: flex-start;
  gap: 10px;
  padding: 12px 15px;
  border-radius: 16px;
  background-color: ${COLORS.damiAvatarBg};
`;

const Message = styled(Text).attrs(WORD_WRAP)`
  flex: 1;
  font-family: ${FONT.regular};
  font-size: 13.5px;
  line-height: 20px;
  color: ${COLORS.ink700};
`;

export const NoticeStrong = styled(Text)`
  font-family: ${FONT.semibold};
  color: ${COLORS.ink900};
`;

// 목록이나 대화 맨 위에 까닭을 알리는 띠.
export function TalkNotice({ icon, children }: { icon: IoniconName; children: ReactNode }) {
  return (
    <Band>
      <Ionicons name={icon} size={18} color={COLORS.ink700} />
      <Message>{children}</Message>
    </Band>
  );
}
