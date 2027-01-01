import { useRef, useState } from 'react';
import { ActivityIndicator, Image, Pressable, Text, TouchableOpacity, View } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import {
  PROFILE_CARD_RADIUS,
  PROFILE_CARD_SHADOW,
  PROFILE_COLORS,
} from '../../constants/profileTheme';
import { WORD_WRAP } from '../../constants/textWrap';
import { FONT } from '../../constants/typography';
import {
  type AuthProvider,
  LOGIN_FAILED_MESSAGE,
  type LoginResult,
} from '../../services/authService';
import { AppleLoginButton } from './AppleLoginButton';

interface GuestLoginCardProps {
  onLogin: (provider: AuthProvider) => Promise<LoginResult>;
  onOpenTerms: () => void;
  onOpenPrivacy: () => void;
}

// 게스트용 로그인 안내. 저장 일정·찜은 로그인해야 쓸 수 있다는 걸 알리고, 로그인 화면과 같은
// 소셜 로그인을 이 자리에서 바로 시작한다.
// 아래 여백 14px는 약관 줄(Terms)의 padding-bottom으로 옮겨 두었다(아래 Terms 주석 참고).
const Card = styled(View)`
  margin-top: 20px;
  padding: 18px 14px 0;
  border-width: 1px;
  border-color: ${COLORS.lineCard};
  border-radius: ${PROFILE_CARD_RADIUS}px;
  background-color: ${COLORS.white};
`;

const Lead = styled(Text).attrs(WORD_WRAP)`
  font-family: ${FONT.semibold};
  font-size: 15px;
  line-height: 22px;
  letter-spacing: -0.2px;
  color: ${COLORS.ink900};
`;

const Meta = styled(Text).attrs(WORD_WRAP)`
  margin: 4px 0 16px;
  font-family: ${FONT.regular};
  font-size: 12px;
  line-height: 17px;
  color: ${COLORS.ink500};
`;

const ErrorText = styled(Text).attrs(WORD_WRAP)`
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

// 약관 안내 문장. 링크를 Text 안에 중첩하면 누르는 높이가 글자 줄(16px)뿐이고 hitSlop도 줄 수
// 없어서, 문장을 가운데 정렬로 줄바꿈되는 가로 줄로 펼치고 두 링크를 각각 따로 누르는 요소로 둔다.
// 링크의 hitSlop이 부모 밖으로 나가면 Android에서 눌리지 않으므로(TouchTargetHelper), 위 간격
// 12px와 카드 아래 여백 14px를 margin 대신 이 줄의 padding으로 둬서 넓힌 영역이 줄 안에 들어가게 한다.
const Terms = styled(View)`
  flex-direction: row;
  flex-wrap: wrap;
  justify-content: center;
  padding: 12px 0 14px;
`;

// 링크와 뒤따르는 조사('과', '에')는 줄이 갈리지 않게 한 묶음으로 둔다. 레이아웃 전용 View라
// 네이티브 뷰로는 평탄화된다.
const TermsGroup = styled(View)`
  flex-direction: row;
`;

const TermsText = styled(Text)`
  font-family: ${FONT.regular};
  font-size: 11px;
  line-height: 16px;
  color: ${COLORS.ink500};
`;

const TermsLink = styled(Text)`
  font-family: ${FONT.regular};
  font-size: 11px;
  line-height: 16px;
  color: ${COLORS.ink700};
  text-decoration-line: underline;
`;

// 16px 줄을 위아래로 넓혀 42px로 맞춘다. 위쪽은 줄의 padding-top(12px)까지만 닿는다. 좌우는 두
// 링크 사이 '과 ' 폭(약 14px)의 절반보다 작게 둬서 서로의 누름 영역이 겹치지 않게 한다.
const TERMS_LINK_HIT_SLOP = { top: 12, bottom: 14, left: 6, right: 6 };
// 조각 끝의 일반 공백은 줄 끝 공백으로 취급돼 플랫폼에 따라 폭에서 빠질 수 있어, 줄 끝 공백으로
// 취급되지 않는 줄바꿈 없는 공백(U+00A0)을 쓴다.
const SPACE = '\u00A0';

const LOGO_STYLE = { width: 18, height: 18 };

export function GuestLoginCard({ onLogin, onOpenTerms, onOpenPrivacy }: GuestLoginCardProps) {
  const [loadingProvider, setLoadingProvider] = useState<AuthProvider | null>(null);
  const [errorMessage, setErrorMessage] = useState('');

  // Apple 버튼에는 disabled가 없어, 진행 중에 또 누른 것은 여기서 막는다.
  const busyRef = useRef(false);

  const handleLogin = async (provider: AuthProvider) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setErrorMessage('');
    setLoadingProvider(provider);
    // 인증 세션을 여는 단계에서 예외가 나도 버튼이 다시 눌리도록 로딩은 늘 푼다.
    try {
      const result = await onLogin(provider);
      if (!result.success) setErrorMessage(result.message);
    } catch {
      setErrorMessage(LOGIN_FAILED_MESSAGE);
    } finally {
      busyRef.current = false;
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

      <AppleLoginButton
        loading={loadingProvider === 'apple'}
        cornerRadius={26}
        onPress={() => handleLogin('apple')}
        style={{ marginTop: 8 }}
      />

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
        <TermsText>로그인하면{SPACE}</TermsText>
        <TermsGroup>
          <Pressable onPress={onOpenTerms} accessibilityRole="link" hitSlop={TERMS_LINK_HIT_SLOP}>
            <TermsLink>이용약관</TermsLink>
          </Pressable>
          <TermsText>과{SPACE}</TermsText>
        </TermsGroup>
        <TermsGroup>
          <Pressable onPress={onOpenPrivacy} accessibilityRole="link" hitSlop={TERMS_LINK_HIT_SLOP}>
            <TermsLink>개인정보 처리방침</TermsLink>
          </Pressable>
          <TermsText>에{SPACE}</TermsText>
        </TermsGroup>
        <TermsText>동의하게{SPACE}</TermsText>
        <TermsText>돼요</TermsText>
      </Terms>
    </Card>
  );
}
