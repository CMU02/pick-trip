import { Text, View } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import { WORD_WRAP } from '../../constants/textWrap';
import { FONT } from '../../constants/typography';
import type { useDamiTalks } from '../../hooks/useDamiTalks';
import { groupTalks } from '../../utils/talks';
import { TalkNotice } from './TalkNotice';
import { TalkLoading, TalkPlaceholder } from './TalkPlaceholder';
import { TalkRow } from './TalkRow';

interface TalkListProps {
  talks: ReturnType<typeof useDamiTalks>;
  // 담이가 답하는 중
  waiting: boolean;
  editing: boolean;
  onOpen: (id: string) => void;
  onStartNew: () => void;
}

const GroupTitle = styled(Text)`
  margin: 14px 0 2px;
  font-family: ${FONT.medium};
  font-size: 13px;
  line-height: 18px;
  color: ${COLORS.gray500};
`;

const Footnote = styled(Text).attrs(WORD_WRAP)`
  margin-top: 16px;
  text-align: center;
  font-family: ${FONT.regular};
  font-size: 12.5px;
  line-height: 18px;
  color: ${COLORS.gray500};
`;

// 대화 탭 목록의 본문. 스크롤과 여백은 화면이 맡는다.
export function TalkList({ talks, waiting, editing, onOpen, onStartNew }: TalkListProps) {
  if (talks.status === 'loading') return <TalkLoading />;
  if (talks.status === 'error') {
    return (
      <TalkPlaceholder
        mood="sad"
        title="대화를 불러오지 못했어요"
        description="홈에서 나누던 대화는 그대로 이어 갈 수 있어요."
        action="다시 불러오기"
        onPress={talks.reload}
      />
    );
  }
  if (!talks.talks.length) {
    return (
      <TalkPlaceholder
        mood="neutral"
        title="아직 나눈 대화가 없어요"
        description="담이에게 물어보면 여기에 남아요."
        action="담이에게 물어보기"
        onPress={onStartNew}
      />
    );
  }
  const now = Date.now();
  return (
    <>
      {waiting && (
        <TalkNotice icon="time-outline">
          담이가 답하고 있어요. 답이 오면 다른 대화를 열 수 있어요.
        </TalkNotice>
      )}
      {groupTalks(talks.talks, now).map((group) => (
        <View key={group.title}>
          <GroupTitle accessibilityRole="header">{group.title}</GroupTitle>
          {group.talks.map((talk, index) => (
            <TalkRow
              key={talk.id}
              talk={talk}
              first={index === 0}
              current={talk.id === talks.currentId}
              waiting={waiting}
              editing={editing}
              now={now}
              onOpen={() => onOpen(talk.id)}
              onRemove={() => talks.remove(talk.id)}
            />
          ))}
        </View>
      ))}
      <Footnote>이 휴대폰에만 저장돼요. 최근 30개까지 남아요.</Footnote>
    </>
  );
}
