import { Image, type ImageSourcePropType } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import type { DamiMood } from '../../types/dami';

const NEUTRAL: ImageSourcePropType = require('../../assets/dami/dami-neutral.png');

// Metro는 정적 require만 묶을 수 있어서 표정마다 직접 적는다. Map이라 'toString' 같은 키도 걸러진다.
const AVATARS = new Map<string, ImageSourcePropType>([
  ['neutral', NEUTRAL],
  ['happy', require('../../assets/dami/dami-happy.png')],
  ['thinking', require('../../assets/dami/dami-thinking.png')],
  ['surprised', require('../../assets/dami/dami-surprised.png')],
  ['sad', require('../../assets/dami/dami-sad.png')],
  ['cheer', require('../../assets/dami/dami-cheer.png')],
] satisfies [DamiMood, ImageSourcePropType][]);

const Avatar = styled(Image)<{ $size: number; $radius: number }>`
  width: ${({ $size }) => $size}px;
  height: ${({ $size }) => $size}px;
  border-radius: ${({ $radius }) => $radius}px;
  background-color: ${COLORS.damiAvatarBg};
`;

// 서버가 모르는 표정을 보내도 빈 이미지가 되지 않게 기본 표정으로 그린다.
export function DamiAvatar({
  mood,
  size = 32,
  radius = size / 2,
}: {
  mood: string;
  size?: number;
  radius?: number;
}) {
  return <Avatar source={AVATARS.get(mood) ?? NEUTRAL} $size={size} $radius={radius} />;
}
