import { useState } from 'react';
import { ActivityIndicator, Image, Text, TouchableOpacity, View } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import {
  PROFILE_CARD_RADIUS,
  PROFILE_CARD_SHADOW,
  PROFILE_COLORS,
} from '../../constants/profileTheme';
import { FONT } from '../../constants/typography';
import type { AuthProvider } from '../../services/authService';

export type GuestLoginResult = { success: true } | { success: false; message: string };

interface GuestLoginCardProps {
  onLogin: (provider: AuthProvider) => Promise<GuestLoginResult>;
  onOpenTerms: () => void;
  onOpenPrivacy: () => void;
}

// 게스트용 로그인 안내. 저장 일정·찜은 로그인해야 쓸 수 있다는 걸 알리고, 로그인 화면과 같은
// 소셜 로그인을 이 자리에서 바로 시작한다.
const Card = styled(View)`
  margin-top: 20px;
  padding: 18px 14px 14px;
  border-width: 1px;
  border-color: ${COLORS.lineCard};
  border-radius: ${PROFILE_CARD_RADIUS}px;
  background-color: ${COLORS.white};
`;

const Lead = styled(Text)`
  font-family: ${FONT.semibold};
  font-size: 15px;
  line-height: 22px;
  letter-spacing: -0.2px;
  color: ${COLORS.ink900};
`;

const Meta = styled(Text)`
  margin: 4px 0 16px;
  font-family: ${FONT.regular};
  font-size: 12px;
  line-height: 17px;
  color: ${COLORS.ink500};
`;

const ErrorText = styled(Text)`
  margin-bottom: 10px;
  font-family: ${FONT.regular};
  font-size: 12px;
  line-height: 17px;
  color: ${COLORS.error};
`;

// 브랜드 가이드 예외: 카카오 노란 배경 + 85% 검정 글자 (screens/AuthScreen.tsx와 같은 값)
const KakaoButton = styled(TouchableOpacity)`
  height: 52px;
  border-radius: 26px;
  flex-direction: row;
  align-items: center;
  justify-content: center;
  gap: 8px;
  background-color: ${PROFILE_COLORS.kakaoBg};
`;

const KakaoLabel = styled(Text)`
  font-family: ${FONT.medium};
  font-size: 15px;
  color: ${PROFILE_COLORS.kakaoText};
`;

// 구글 브랜딩 가이드: 흰 배경 + #747775 테두리 + Roboto Medium 글자 (screens/AuthScreen.tsx와 같은 값)
const GoogleButton = styled(TouchableOpacity)`
  margin-top: 8px;
  height: 52px;
  border-radius: 26px;
  border-width: 1px;
  border-color: ${PROFILE_COLORS.googleBorder};
  flex-direction: row;
  align-items: center;
  justify-content: center;
  gap: 10px;
  background-color: ${COLORS.white};
`;

const GoogleLabel = styled(Text)`
  font-family: Roboto-Medium;
  font-size: 15px;
  line-height: 21px;
  color: ${PROFILE_COLORS.googleText};
`;

const Terms = styled(Text)`
  margin-top: 12px;
  font-family: ${FONT.regular};
  font-size: 11px;
  line-height: 16px;
  text-align: center;
  color: ${COLORS.ink500};
`;

const TermsLink = styled(Text)`
  font-family: ${FONT.regular};
  color: ${COLORS.ink700};
  text-decoration-line: underline;
`;

const LOGO_STYLE = { width: 18, height: 18 };
// services/authService.ts의 실패 문구와 같다.
const LOGIN_FAILED_MESSAGE = '로그인에 실패했습니다. 잠시 후 다시 시도해주세요.';

export function GuestLoginCard({ onLogin, onOpenTerms, onOpenPrivacy }: GuestLoginCardProps) {
  const [loadingProvider, setLoadingProvider] = useState<AuthProvider | null>(null);
  const [errorMessage, setErrorMessage] = useState('');

  const handleLogin = async (provider: AuthProvider) => {
    setErrorMessage('');
    setLoadingProvider(provider);
    // 인증 세션을 여는 단계에서 예외가 나도 버튼이 다시 눌리도록 로딩은 늘 푼다.
    try {
      const result = await onLogin(provider);
      if (!result.success) setErrorMessage(result.message);
    } catch {
      setErrorMessage(LOGIN_FAILED_MESSAGE);
    } finally {
      setLoadingProvider(null);
    }
  };

  return (
    <Card style={PROFILE_CARD_SHADOW}>
      <Lead>로그인하면 만든 일정을 저장하고{'\n'}함께 갈 사람에게 공유할 수 있어요</Lead>
      <Meta>저장한 일정과 찜한 장소는 로그인해야 모아 볼 수 있어요</Meta>

      {errorMessage !== '' && <ErrorText>{errorMessage}</ErrorText>}

      <KakaoButton
        onPress={() => handleLogin('kakao')}
        activeOpacity={0.85}
        disabled={loadingProvider !== null}
        accessibilityRole="button"
        accessibilityLabel="카카오 로그인"
      >
        {loadingProvider === 'kakao' ? (
          <ActivityIndicator color={COLORS.black} />
        ) : (
          <>
            <Image
              source={require('../../assets/auth/kakao-symbol.png')}
              style={LOGO_STYLE}
              resizeMode="contain"
            />
            <KakaoLabel>카카오 로그인</KakaoLabel>
          </>
        )}
      </KakaoButton>

      <GoogleButton
        onPress={() => handleLogin('google')}
        activeOpacity={0.85}
        disabled={loadingProvider !== null}
        accessibilityRole="button"
        accessibilityLabel="Google 계정으로 로그인"
      >
        {loadingProvider === 'google' ? (
          <ActivityIndicator color={PROFILE_COLORS.googleText} />
        ) : (
          <>
            <Image
              source={require('../../assets/auth/google-g-logo.png')}
              style={LOGO_STYLE}
              resizeMode="contain"
            />
            <GoogleLabel>Google 계정으로 로그인</GoogleLabel>
          </>
        )}
      </GoogleButton>

      <Terms>
        로그인하면{' '}
        <TermsLink onPress={onOpenTerms} accessibilityRole="link">
          이용약관
        </TermsLink>
        과{' '}
        <TermsLink onPress={onOpenPrivacy} accessibilityRole="link">
          개인정보 처리방침
        </TermsLink>
        에 동의하게 돼요
      </Terms>
    </Card>
  );
}
