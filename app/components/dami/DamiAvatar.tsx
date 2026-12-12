import { Image, type ImageSourcePropType } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import type { DamiMood } from '../../types/dami';

// Metro는 정적 require만 묶을 수 있어서 표정마다 직접 적는다.
const AVATARS: Record<DamiMood, ImageSourcePropType> = {
  neutral: require('../../assets/dami/dami-neutral.png'),
  happy: require('../../assets/dami/dami-happy.png'),
  thinking: require('../../assets/dami/dami-thinking.png'),
  surprised: require('../../assets/dami/dami-surprised.png'),
  sad: require('../../assets/dami/dami-sad.png'),
  cheer: require('../../assets/dami/dami-cheer.png'),
};

const Avatar = styled(Image)`
  width: 32px;
  height: 32px;
  border-radius: 16px;
  background-color: ${COLORS.damiAvatarBg};
`;

// 서버가 모르는 표정을 보내도 빈 이미지가 되지 않게 기본 표정으로 그린다.
export function DamiAvatar({ mood }: { mood: string }) {
  return (
    <Avatar source={Object.hasOwn(AVATARS, mood) ? AVATARS[mood as DamiMood] : AVATARS.neutral} />
  );
}
