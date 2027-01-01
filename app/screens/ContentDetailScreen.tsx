import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import { LinearGradient } from 'expo-linear-gradient';
import { setStatusBarStyle } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import {
  Linking,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Platform,
  ScrollView,
  Share,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated, { useAnimatedStyle, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import styled from 'styled-components';
import { CircleIconButton } from '../components/atoms/CircleIconButton';
import { GlassPressable } from '../components/atoms/GlassPressable';
import { IosStatusBarStyle } from '../components/atoms/IosStatusBarStyle';
import { PlacePhoto } from '../components/atoms/PlacePhoto';
import { ContentDetailSkeleton } from '../components/molecules/ContentDetailSkeleton';
import { NearbyContentCard } from '../components/molecules/NearbyContentCard';
import { CATEGORIES } from '../constants/categories';
import { COLORS } from '../constants/colors';
import { CONTENT_THEME } from '../constants/contentTheme';
import { GLASS_CTA_SHADOW, GLASS_STRONG_TINT } from '../constants/glass';
import { KAKAO_MAP_JS_KEY } from '../constants/kakao';
import { APP_BAR_HEIGHT, SCREEN_SIDE_PADDING } from '../constants/layout';
import { REGIONS } from '../constants/regions';
import { WORD_WRAP } from '../constants/textWrap';
import { FONT } from '../constants/typography';
import { useNearbyContents } from '../hooks/useNearbyContents';
import { useToast } from '../hooks/useToast';
import { fetchContentDetail } from '../services/contentService';
import { LIQUID_GLASS } from '../services/liquidGlass';
import type { Content } from '../types/content';
import type { IoniconName } from '../types/icon';
import { getAddressArea } from '../utils/addressArea';
import { detailDockBottom } from '../utils/bottomInsetPadding';
import { isSurelyIndoor } from '../utils/contentMeta';
import { buildKakaoMapHtml } from '../utils/kakaoMapHtml';
import { buildKakaoDirectionsToLink, buildKakaoMapLink } from '../utils/kakaoPlaceLink';
import { toUseTimeLines } from '../utils/useTimeLines';

interface ContentDetailScreenProps {
  contentId: string;
  favorite?: boolean;
  onToggleFavorite?: (content: Content) => void;
  // 로드된 콘텐츠 이름이 확정되면 알려준다. 게이트가 이 시점에 "최근 본 장소"를 남긴다.
  onTitleReady?: (title: string) => void;
  inBasket?: boolean;
  // 담기/빼기. 성공했을 때만 토스트를 띄우려고 결과를 받는다.
  onToggleBasket?: (content: Content) => Promise<boolean>;
  // 근처 장소 줄을 눌렀을 때. 없으면 "근처 장소" 섹션 자체를 안 보여준다.
  onPressNearby?: (contentId: string) => void;
}

const HERO_HEIGHT = 360;
// 사진을 받는 동안에도 흰 상태 바 글자가 읽히는 어두운 바탕
const HERO_LOADING_COLOR = '#222222';
// 흰 시트가 사진 위로 겹쳐 올라오는 만큼
const SHEET_OVERLAP = 28;
const CIRCLE_BUTTON_SIZE = 40;
const DOCK_BUTTON_HEIGHT = 52;
const DOCK_PADDING_TOP = 18;
// 시안 android.js: Android에서는 뒤로를 화살표, 공유를 점 세 개 연결 모양으로 바꾼다.
const BACK_ICON: IoniconName = Platform.OS === 'android' ? 'arrow-back' : 'chevron-back';
const SHARE_ICON: IoniconName =
  Platform.OS === 'android' ? 'share-social-outline' : 'share-outline';

const Screen = styled(View)`
  flex: 1;
  background-color: ${COLORS.white};
`;

const Hero = styled(View)`
  height: ${HERO_HEIGHT}px;
  background-color: ${HERO_LOADING_COLOR};
`;

// 상태 바·원형 버튼이 사진 위에서 읽히도록 위쪽에 까는 그늘 (시안 .hero::before)
const HeroTopShade = styled(LinearGradient)`
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 140px;
`;

const DotRow = styled(View)`
  position: absolute;
  left: 0;
  right: 0;
  bottom: ${SHEET_OVERLAP + 16}px;
  flex-direction: row;
  justify-content: center;
  gap: 5px;
`;

const Dot = styled(View)<{ $active: boolean; $onPhoto: boolean }>`
  width: ${({ $active }) => ($active ? 16 : 6)}px;
  height: 6px;
  border-radius: 3px;
  background-color: ${({ $active, $onPhoto }) =>
    $onPhoto
      ? $active
        ? COLORS.white
        : CONTENT_THEME.heroDot
      : $active
        ? COLORS.coral500
        : COLORS.coral300};
`;

const Sheet = styled(View)`
  margin-top: -${SHEET_OVERLAP}px;
  border-top-left-radius: 28px;
  border-top-right-radius: 28px;
  background-color: ${COLORS.white};
  padding: 22px ${SCREEN_SIDE_PADDING}px 0;
`;

const ChipRow = styled(View)`
  flex-direction: row;
  gap: 6px;
`;

const Chip = styled(View)<{ $dark?: boolean }>`
  height: 30px;
  padding-horizontal: 12px;
  border-radius: 15px;
  border-width: 1px;
  align-items: center;
  justify-content: center;
  background-color: ${({ $dark }) => ($dark ? COLORS.coral600 : COLORS.white)};
  border-color: ${({ $dark }) => ($dark ? COLORS.coral600 : CONTENT_THEME.chipBorder)};
`;

const ChipLabel = styled(Text)<{ $dark?: boolean }>`
  font-family: ${FONT.medium};
  font-size: 12px;
  color: ${({ $dark }) => ($dark ? COLORS.white : CONTENT_THEME.chipText)};
`;

const PlaceName = styled(Text).attrs(WORD_WRAP)`
  margin-top: 12px;
  font-family: ${FONT.bold};
  font-size: 24px;
  line-height: 32px;
  letter-spacing: -0.4px;
  color: ${COLORS.black};
`;

const PlaceMeta = styled(Text)`
  margin-top: 4px;
  font-family: ${FONT.regular};
  font-size: 12px;
  line-height: 17px;
  color: ${COLORS.ink500};
`;

const Intro = styled(Text).attrs(WORD_WRAP)`
  margin-top: 12px;
  font-family: ${FONT.regular};
  font-size: 14px;
  line-height: 21px;
  color: ${COLORS.ink700};
`;

// 실제로는 안 보이지만(height: 0 + overflow: hidden), 줄바꿈 제한 없이 렌더링해서
// onTextLayout으로 전체 줄 수를 재는 용도. Intro와 같은 글자 스타일이어야 줄바꿈 위치가 같다.
const IntroMeasure = styled(Text).attrs(WORD_WRAP)`
  font-family: ${FONT.regular};
  font-size: 14px;
  line-height: 21px;
  height: 0;
  overflow: hidden;
  opacity: 0;
`;

const ExpandToggle = styled(TouchableOpacity)`
  flex-direction: row;
  align-items: center;
  align-self: flex-start;
  gap: 2px;
  margin-top: 4px;
`;

const ExpandToggleLabel = styled(Text)`
  font-family: ${FONT.medium};
  font-size: 13px;
  color: ${COLORS.ink500};
`;

const Section = styled(View)`
  margin-top: 26px;
`;

const SectionTitle = styled(Text)`
  margin-bottom: 12px;
  font-family: ${FONT.bold};
  font-size: 17px;
  line-height: 24px;
  color: ${COLORS.black};
`;

// 시안 .info-grid: 짧은 값은 두 칸, 긴 값은 한 줄 전체.
const InfoGrid = styled(View)`
  flex-direction: row;
  flex-wrap: wrap;
  gap: 8px;
`;

const InfoCard = styled(View)<{ $wide: boolean }>`
  padding: 12px;
  border-radius: 14px;
  border-width: 1px;
  border-color: ${COLORS.line};
  ${({ $wide }) => ($wide ? 'width: 100%;' : 'flex-basis: 40%; flex-grow: 1;')}
`;

const InfoLabelRow = styled(View)`
  flex-direction: row;
  align-items: center;
  gap: 5px;
`;

const InfoLabel = styled(Text)`
  font-family: ${FONT.regular};
  font-size: 12px;
  line-height: 17px;
  color: ${COLORS.ink500};
`;

const InfoValue = styled(Text).attrs(WORD_WRAP)<{ $long: boolean }>`
  margin-top: 6px;
  font-family: ${({ $long }) => ($long ? FONT.medium : FONT.semibold)};
  font-size: ${({ $long }) => ($long ? 14 : 15)}px;
  line-height: 20px;
  color: ${COLORS.ink900};
`;

// 운영시간 전용 — [구분] 제목은 굵게, "- " 항목은 점을 붙이고, ※ 안내는 옅게 보여준다.
const UseTimeColumn = styled(View)`
  margin-top: 6px;
  gap: 2px;
`;

const UseTimeHeader = styled(Text).attrs(WORD_WRAP)<{ $first: boolean }>`
  font-family: ${FONT.bold};
  font-size: 14px;
  line-height: 20px;
  color: ${COLORS.ink900};
  margin-top: ${({ $first }) => ($first ? 0 : 6)}px;
`;

const UseTimeText = styled(Text).attrs(WORD_WRAP)<{ $muted?: boolean }>`
  font-family: ${FONT.medium};
  font-size: ${({ $muted }) => ($muted ? 12 : 14)}px;
  line-height: 20px;
  color: ${({ $muted }) => ($muted ? COLORS.ink500 : COLORS.ink900)};
`;

const VisitorStatsCard = styled(View)`
  flex-direction: row;
  padding: 14px 0;
  border-radius: 14px;
  border-width: 1px;
  border-color: ${COLORS.line};
`;

const VisitorStatItem = styled(View)`
  flex: 1;
  align-items: center;
  gap: 4px;
`;

const VisitorStatDivider = styled(View)`
  width: 1px;
  background-color: ${COLORS.line};
`;

const VisitorStatValue = styled(Text)`
  font-family: ${FONT.bold};
  font-size: 16px;
  color: ${COLORS.ink900};
`;

const VisitorStatLabel = styled(Text)`
  font-family: ${FONT.regular};
  font-size: 11px;
  color: ${COLORS.ink500};
`;

const VisitorStatPeriod = styled(Text)`
  font-family: ${FONT.regular};
  font-size: 9.5px;
  color: ${COLORS.ink500};
`;

const VisitorStatsNotice = styled(Text).attrs(WORD_WRAP)`
  margin-top: 8px;
  font-family: ${FONT.regular};
  font-size: 11px;
  color: ${COLORS.ink500};
`;

const MapCard = styled(View)`
  height: 150px;
  border-radius: 16px;
  overflow: hidden;
  border-width: 1px;
  border-color: ${COLORS.line};
  background-color: #f2f2f2;
`;

// 지도 미리보기는 보기만 한다. 터치는 위의 MapTapArea가 받고, 화면 읽기 초점이 지도 안(줌 컨트롤 등)으로
// 들어가지 않게 접근성 트리에서도 숨긴다.
const MapPreview = styled(View)`
  flex: 1;
`;

// 지도 위를 덮어 누르면 카카오맵으로 연다. WebView 안의 지도 끌기와 겹치지 않게 미리보기로만 쓴다.
const MapTapArea = styled(TouchableOpacity)`
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
`;

// 카카오맵 JS 키를 아직 안 넣었을 때(EXPO_PUBLIC_KAKAO_MAP_JS_KEY 미설정) WebView가
// 빈 화면으로 깨져 보이는 대신, 무엇이 필요한지 알려주는 자리표시자를 보여준다.
const MapPlaceholder = styled(View)`
  flex: 1;
  align-items: center;
  justify-content: center;
  padding: 12px;
`;

const MapPlaceholderText = styled(Text)`
  font-family: ${FONT.regular};
  font-size: 12px;
  color: ${COLORS.ink500};
  text-align: center;
`;

// '주소 복사'(30pt) 위아래 터치 여유. Android는 자식 hitSlop이 부모 경계를 넘지 못해서, 줄을 위아래로
// 같은 만큼 넓히고 음수 여백으로 되돌려 보이는 배치는 그대로 둔다(ExploreCategoryChips와 같은 방식).
const ADDRESS_TOUCH_EXTRA = 7;

const AddressRow = styled(View)`
  margin-top: ${10 - ADDRESS_TOUCH_EXTRA}px;
  margin-bottom: -${ADDRESS_TOUCH_EXTRA}px;
  padding-vertical: ${ADDRESS_TOUCH_EXTRA}px;
  flex-direction: row;
  align-items: center;
  gap: 8px;
`;

const AddressText = styled(Text).attrs(WORD_WRAP)`
  flex: 1;
  font-family: ${FONT.regular};
  font-size: 13px;
  line-height: 19px;
  color: ${COLORS.ink700};
`;

const SmallButton = styled(TouchableOpacity)`
  height: 30px;
  padding-horizontal: 12px;
  border-radius: 15px;
  border-width: 1px;
  border-color: ${COLORS.lineStrong};
  flex-direction: row;
  align-items: center;
  gap: 4px;
`;

const SmallButtonLabel = styled(Text)`
  font-family: ${FONT.medium};
  font-size: 12px;
  color: ${COLORS.ink900};
`;

const NearbyRows = styled(View)`
  gap: 10px;
`;

const CenterBox = styled(View)`
  height: ${HERO_HEIGHT}px;
  align-items: center;
  justify-content: center;
`;

const ErrorText = styled(Text).attrs(WORD_WRAP)`
  font-family: ${FONT.regular};
  font-size: 13px;
  color: ${COLORS.ink500};
`;

// 상태 바 + 앱 바. 사진 위에서는 투명하고, 시트가 앱 바 밑에 닿으면 흰 바탕에 제목이 뜬다.
const TopBar = styled(View)`
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
`;

const TopBarBackground = styled(Animated.View)`
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  /* 유리 화면에서는 아래 테두리 없이 살짝 비치는 흰 띠로 둔다. 투명도 애니메이션이라 유리를 쓰지 않는다. */
  background-color: ${LIQUID_GLASS ? 'rgba(255,255,255,0.9)' : COLORS.white};
  border-bottom-width: ${LIQUID_GLASS ? 0 : 1}px;
  border-bottom-color: ${COLORS.line};
`;

const AppBarRow = styled(View)`
  height: ${APP_BAR_HEIGHT}px;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  padding-horizontal: ${SCREEN_SIDE_PADDING}px;
`;

const BarTitle = styled(Animated.Text)`
  position: absolute;
  left: ${SCREEN_SIDE_PADDING + CIRCLE_BUTTON_SIZE * 2 + 8 + 16}px;
  right: ${SCREEN_SIDE_PADDING + CIRCLE_BUTTON_SIZE * 2 + 8 + 16}px;
  text-align: center;
  font-family: ${FONT.semibold};
  font-size: 16px;
  line-height: 22px;
  color: ${COLORS.ink900};
`;

const BarActions = styled(View)`
  flex-direction: row;
  gap: 8px;
`;

const Dock = styled(LinearGradient)`
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  padding-top: ${DOCK_PADDING_TOP}px;
  padding-horizontal: ${SCREEN_SIDE_PADDING}px;
`;

const DockRow = styled(View)`
  flex-direction: row;
  gap: 10px;
`;

const BasketButton = styled(TouchableOpacity)<{ $added: boolean }>`
  flex: 1;
  height: ${DOCK_BUTTON_HEIGHT}px;
  border-radius: ${DOCK_BUTTON_HEIGHT / 2}px;
  border-width: 1px;
  flex-direction: row;
  align-items: center;
  justify-content: center;
  gap: 7px;
  background-color: ${({ $added }) => ($added ? COLORS.white : COLORS.coral500)};
  border-color: ${({ $added }) => ($added ? COLORS.lineStrong : COLORS.coral500)};
`;

// 유리 화면의 담김 버튼(유리)과 담기 버튼(코랄 단색) 모양. 담김 상태가 바뀌면 부품을 바꿔 끼운다.
const GLASS_BASKET_BUTTON = {
  height: DOCK_BUTTON_HEIGHT,
  flexDirection: 'row',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 7,
} as const;
const GLASS_BASKET_OUTER = { flex: 1 } as const;

const BasketButtonLabel = styled(Text)<{ $added: boolean }>`
  font-family: ${FONT.semibold};
  font-size: 16px;
  color: ${({ $added }) => ($added ? COLORS.ink900 : COLORS.white)};
`;

// 백엔드 원본(TourAPI)이 줄바꿈을 <br> 태그로 넣어서 준다(예: "11:30~18:00<br>- 마지막 주문 17:00").
// RN Text는 HTML을 해석 안 해서 그대로 두면 "<br>" 글자가 그대로 보이므로 줄바꿈으로 바꿔준다.
function withLineBreaks(text: string): string {
  return text.replace(/<br\s*\/?>/gi, '\n');
}

// 소개 문구가 이 줄 수를 넘으면 접어두고 "더 보기"로 펼칠 수 있게 한다.
const INTRO_COLLAPSED_LINES = 3;
// 이 길이를 넘거나 여러 줄인 값은 반 칸 카드에 넣으면 잘게 꺾여서 한 줄 전체 카드로 보낸다.
const SHORT_INFO_MAX_LENGTH = 14;

interface InfoItem {
  key: string;
  icon: IoniconName;
  label: string;
  value: string;
  wide: boolean;
}

// 상세 API에 실제로 있는 이용 정보만 카드로 만든다. 값이 없는 항목은 통째로 뺀다.
function toInfoItems(content: Content): InfoItem[] {
  const rows: { key: string; icon: IoniconName; label: string; value: string | null }[] = [
    { key: 'restDate', icon: 'calendar-outline', label: '휴무일', value: content.restDate },
    { key: 'parking', icon: 'car-outline', label: '주차', value: content.parking },
    {
      key: 'stayDuration',
      icon: 'hourglass-outline',
      label: '예상 체류',
      value: content.stayDuration,
    },
    {
      key: 'reservation',
      icon: 'bookmark-outline',
      label: '예약',
      value: content.reservationRequired,
    },
  ];
  const items = rows
    .filter((row): row is typeof row & { value: string } => Boolean(row.value?.trim()))
    .map((row) => {
      const value = withLineBreaks(row.value).trim();
      return {
        ...row,
        value,
        wide: value.length > SHORT_INFO_MAX_LENGTH || value.includes('\n'),
      };
    });
  // 반 칸 카드끼리 붙어 두 칸이 채워지도록 짧은 값을 먼저 둔다.
  return [...items.filter((item) => !item.wide), ...items.filter((item) => item.wide)];
}

// 콘텐츠 카드에서 들어오는 상세 화면. 스택 헤더를 숨기고 사진 위 원형 버튼(뒤로·찜·공유)을 쓴다.
export function ContentDetailScreen({
  contentId,
  favorite = false,
  onToggleFavorite,
  onTitleReady,
  inBasket = false,
  onToggleBasket,
  onPressNearby,
}: ContentDetailScreenProps) {
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  const topBarHeight = insets.top + APP_BAR_HEIGHT;
  const { showToast, toast } = useToast(topBarHeight + 8);
  const {
    data: content,
    isLoading,
    isError,
  } = useQuery({
    queryKey: ['content-detail', contentId],
    queryFn: () => fetchContentDetail(contentId),
  });
  const { data: nearbyItems } = useNearbyContents(contentId, 3);

  const category = content && CATEGORIES.find((c) => c.id === content.category);
  const regionName = content && REGIONS.find((r) => r.id === content.regionId)?.name;
  const placeMeta = content
    ? [regionName, getAddressArea(content.address)].filter(Boolean).join(' ')
    : '';
  const infoItems = content ? toInfoItems(content) : [];
  // 공백이나 <br>만 든 운영시간은 빈 카드가 되므로 줄이 하나라도 있을 때만 보여 준다.
  const useTimeLines = content?.useTime ? toUseTimeLines(content.useTime) : [];
  const hasPhoto = Boolean(content && content.images.length > 0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: content.name이 처음 확정될 때 한 번만 반영하면 된다
  useEffect(() => {
    if (content) onTitleReady?.(content.name);
  }, [content?.name]);

  const [isIntroExpanded, setIsIntroExpanded] = useState(false);
  // 3줄을 넘는 소개만 "더 보기" 토글을 보여준다 — 짧은 소개엔 눌러도 아무 변화 없는
  // 버튼이 뜨면 안 되니, 실제로 넘치는지 IntroMeasure의 onTextLayout으로 먼저 재본다.
  const [introOverflows, setIntroOverflows] = useState(false);
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [failedPhotos, setFailedPhotos] = useState<ReadonlySet<string>>(new Set());
  const activePhoto = content?.images[activeImageIndex];
  // 지금 보이는 장이 분류 그림이면 바탕이 옅어 흰 점·흰 상태 바 글자가 읽히지 않는다.
  const onPhoto = activePhoto !== undefined && !failedPhotos.has(activePhoto);
  // 시트 윗변이 앱 바 밑에 닿으면 앱 바를 흰 바탕으로 바꾼다.
  const [scrolled, setScrolled] = useState(false);
  const scrolledAt = HERO_HEIGHT - SHEET_OVERLAP - topBarHeight;

  // 사진 위에서는 흰 상태 바 글자, 흰 앱 바·분류 그림 위에서는 검은 글자.
  const lightStatusBar = onPhoto && !scrolled;
  useFocusEffect(
    useCallback(() => {
      setStatusBarStyle(lightStatusBar ? 'light' : 'dark');
      return () => setStatusBarStyle('dark');
    }, [lightStatusBar]),
  );

  const barBackgroundStyle = useAnimatedStyle(() => ({
    opacity: withTiming(scrolled ? 1 : 0, { duration: 220 }),
  }));
  const barTitleStyle = useAnimatedStyle(() => ({
    opacity: withTiming(scrolled ? 1 : 0, { duration: 200 }),
    transform: [{ translateY: withTiming(scrolled ? 0 : 4, { duration: 200 }) }],
  }));

  const handleScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const next = e.nativeEvent.contentOffset.y > scrolledAt;
    if (next !== scrolled) setScrolled(next);
  };

  const handleCarouselScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    setActiveImageIndex(Math.round(e.nativeEvent.contentOffset.x / screenWidth));
  };

  const handlePhotoSettled = (uri: string, loaded: boolean) => {
    if (!loaded) setFailedPhotos((prev) => new Set(prev).add(uri));
  };

  const handleBack = () => {
    if (navigation.canGoBack()) navigation.goBack();
  };

  const handleShare = async () => {
    if (!content) return;
    try {
      await Share.share({
        message: `${content.name}\n${content.address}\n${buildKakaoMapLink(content)}`,
      });
    } catch {
      showToast('공유하지 못했어요');
    }
  };

  const handleCopyAddress = async () => {
    if (!content) return;
    try {
      await Clipboard.setStringAsync(content.address);
      showToast('주소를 복사했어요');
    } catch {
      showToast('주소를 복사하지 못했어요');
    }
  };

  // 카카오맵 앱이 깔려있으면 앱으로, 없으면 웹으로 열리는 범용 링크다.
  const openKakaoMap = async (url: string) => {
    try {
      await Linking.openURL(url);
    } catch {
      showToast('카카오맵을 열지 못했어요');
    }
  };

  const handleOpenMap = () => {
    if (content) void openKakaoMap(buildKakaoMapLink(content));
  };

  const handleOpenDirections = () => {
    if (content) void openKakaoMap(buildKakaoDirectionsToLink(content));
  };

  const handleToggleBasket = async () => {
    if (!content || !onToggleBasket) return;
    const wasAdded = inBasket;
    const ok = await onToggleBasket(content);
    if (!ok) return;
    showToast(`${content.name} ${wasAdded ? '바구니에서 뺐어요' : '바구니에 담았어요'}`);
  };

  const dockBottom = detailDockBottom(insets.bottom, Platform.OS);
  const dockHeight = DOCK_PADDING_TOP + DOCK_BUTTON_HEIGHT + dockBottom;

  return (
    <Screen>
      <IosStatusBarStyle style={lightStatusBar ? 'light' : 'dark'} />
      <ScrollView
        style={{ flex: 1 }}
        showsVerticalScrollIndicator={false}
        onScroll={handleScroll}
        scrollEventThrottle={16}
        contentContainerStyle={{ paddingBottom: dockHeight + 24 }}
      >
        {isLoading && (
          <ContentDetailSkeleton heroHeight={HERO_HEIGHT} sheetOverlap={SHEET_OVERLAP} />
        )}
        {isError && (
          <CenterBox>
            <ErrorText>정보를 불러오지 못했어요.</ErrorText>
          </CenterBox>
        )}
        {content && (
          <>
            {hasPhoto ? (
              <Hero>
                <ScrollView
                  horizontal
                  pagingEnabled
                  showsHorizontalScrollIndicator={false}
                  onMomentumScrollEnd={handleCarouselScrollEnd}
                >
                  {content.images.map((uri, index) => (
                    // TourAPI 원본 데이터에 같은 사진 URL이 두 번 들어있는 경우가 있어서 uri를
                    // key로 쓰면 중복될 수 있다 — 화면을 새로 열 때마다 통째로 새로 오는 정적
                    // 목록이라 인덱스를 key로 써도 안전하다.
                    <PlacePhoto
                      // biome-ignore lint/suspicious/noArrayIndexKey: 위 설명 참고
                      key={index}
                      uri={uri}
                      category={content.category}
                      width={screenWidth}
                      height={HERO_HEIGHT}
                      loadingColor={HERO_LOADING_COLOR}
                      onSettled={handlePhotoSettled}
                    />
                  ))}
                </ScrollView>
                {onPhoto && (
                  <HeroTopShade
                    colors={[CONTENT_THEME.heroShadeTop, 'rgba(0, 0, 0, 0)']}
                    pointerEvents="none"
                  />
                )}
                {content.images.length > 1 && (
                  <DotRow pointerEvents="none">
                    {content.images.map((_, index) => (
                      // biome-ignore lint/suspicious/noArrayIndexKey: 위 Image와 같은 이유
                      <Dot key={index} $active={index === activeImageIndex} $onPhoto={onPhoto} />
                    ))}
                  </DotRow>
                )}
              </Hero>
            ) : (
              <PlacePhoto
                uri={null}
                category={content.category}
                width={screenWidth}
                height={HERO_HEIGHT}
              />
            )}
            <Sheet>
              <ChipRow>
                {category && (
                  <Chip $dark>
                    <ChipLabel $dark>{category.label}</ChipLabel>
                  </Chip>
                )}
                {isSurelyIndoor(content) && (
                  <Chip>
                    <ChipLabel>실내</ChipLabel>
                  </Chip>
                )}
              </ChipRow>
              <PlaceName accessibilityRole="header">{content.name}</PlaceName>
              {placeMeta !== '' && <PlaceMeta>{placeMeta}</PlaceMeta>}
              {content.summary !== '' && (
                <>
                  <Intro numberOfLines={isIntroExpanded ? undefined : INTRO_COLLAPSED_LINES}>
                    {content.summary}
                  </Intro>
                  {/* 화면엔 안 보이고 줄 수만 재서, 실제로 넘칠 때만 토글을 보여준다 */}
                  <IntroMeasure
                    importantForAccessibility="no"
                    accessibilityElementsHidden
                    onTextLayout={(e) =>
                      setIntroOverflows(e.nativeEvent.lines.length > INTRO_COLLAPSED_LINES)
                    }
                  >
                    {content.summary}
                  </IntroMeasure>
                  {introOverflows && (
                    <ExpandToggle
                      onPress={() => setIsIntroExpanded((prev) => !prev)}
                      activeOpacity={0.7}
                      hitSlop={{ top: 12, bottom: 12, left: 8, right: 8 }}
                      accessibilityRole="button"
                      accessibilityState={{ expanded: isIntroExpanded }}
                    >
                      <ExpandToggleLabel>{isIntroExpanded ? '접기' : '더 보기'}</ExpandToggleLabel>
                      <Ionicons
                        name={isIntroExpanded ? 'chevron-up' : 'chevron-down'}
                        size={12}
                        color={COLORS.ink500}
                      />
                    </ExpandToggle>
                  )}
                </>
              )}

              {(useTimeLines.length > 0 || infoItems.length > 0) && (
                <Section>
                  <SectionTitle accessibilityRole="header">이용 정보</SectionTitle>
                  <InfoGrid>
                    {useTimeLines.length > 0 && (
                      <InfoCard $wide>
                        <InfoLabelRow>
                          <Ionicons name="time-outline" size={14} color={COLORS.ink500} />
                          <InfoLabel>운영시간</InfoLabel>
                        </InfoLabelRow>
                        <UseTimeColumn>
                          {useTimeLines.map((line, i) =>
                            line.kind === 'header' ? (
                              // biome-ignore lint/suspicious/noArrayIndexKey: 같은 문구가 반복될 수 있는 고정 목록
                              <UseTimeHeader key={i} $first={i === 0}>
                                {line.text}
                              </UseTimeHeader>
                            ) : (
                              // biome-ignore lint/suspicious/noArrayIndexKey: 같은 문구가 반복될 수 있는 고정 목록
                              <UseTimeText key={i} $muted={line.kind === 'note'}>
                                {line.kind === 'item' ? `· ${line.text}` : line.text}
                              </UseTimeText>
                            ),
                          )}
                        </UseTimeColumn>
                      </InfoCard>
                    )}
                    {infoItems.map((item) => (
                      <InfoCard key={item.key} $wide={item.wide}>
                        <InfoLabelRow>
                          <Ionicons name={item.icon} size={14} color={COLORS.ink500} />
                          <InfoLabel>{item.label}</InfoLabel>
                        </InfoLabelRow>
                        <InfoValue $long={item.wide}>{item.value}</InfoValue>
                      </InfoCard>
                    ))}
                  </InfoGrid>
                </Section>
              )}

              {content.visitorStats && (
                <Section>
                  <SectionTitle accessibilityRole="header">방문자 수</SectionTitle>
                  <VisitorStatsCard>
                    <VisitorStatItem>
                      <VisitorStatValue>
                        {content.visitorStats.totalVisitors == null
                          ? '-'
                          : `${content.visitorStats.totalVisitors.toLocaleString('ko-KR')}명`}
                      </VisitorStatValue>
                      <VisitorStatLabel>총 방문자수</VisitorStatLabel>
                    </VisitorStatItem>
                    {content.visitorStats.dailyAverageVisitors != null && (
                      <>
                        <VisitorStatDivider />
                        <VisitorStatItem>
                          <VisitorStatValue>
                            {content.visitorStats.dailyAverageVisitors.toLocaleString('ko-KR')}명
                          </VisitorStatValue>
                          {/* 라벨은 이 값이 "일 평균"이라는 의미를 항상 보여줘야 한다 —
                              period는 그 아래 각주로만 덧붙인다. */}
                          <VisitorStatLabel>일 평균</VisitorStatLabel>
                          {content.visitorStats.period && (
                            <VisitorStatPeriod>{content.visitorStats.period}</VisitorStatPeriod>
                          )}
                        </VisitorStatItem>
                      </>
                    )}
                  </VisitorStatsCard>
                  <VisitorStatsNotice>
                    {regionName ?? '이 지역'} 기준 근사값이에요 ({content.visitorStats.baseDate}{' '}
                    기준 · {content.visitorStats.source})
                  </VisitorStatsNotice>
                </Section>
              )}

              <Section>
                <SectionTitle accessibilityRole="header">위치</SectionTitle>
                <MapCard>
                  {KAKAO_MAP_JS_KEY ? (
                    <MapPreview
                      pointerEvents="none"
                      accessibilityElementsHidden
                      importantForAccessibility="no-hide-descendants"
                    >
                      <WebView
                        originWhitelist={['*']}
                        scrollEnabled={false}
                        // baseUrl은 일부러 안 준다 — buildKakaoMapHtml 상단 주석 참고.
                        source={{
                          html: buildKakaoMapHtml({
                            appKey: KAKAO_MAP_JS_KEY,
                            latitude: content.latitude,
                            longitude: content.longitude,
                            label: content.name,
                          }),
                        }}
                      />
                    </MapPreview>
                  ) : (
                    <MapPlaceholder>
                      <MapPlaceholderText>
                        카카오맵 키가 아직 설정되지 않았어요.{'\n'}
                        EXPO_PUBLIC_KAKAO_MAP_JS_KEY를 .env에 추가해주세요.
                      </MapPlaceholderText>
                    </MapPlaceholder>
                  )}
                  <MapTapArea
                    onPress={handleOpenMap}
                    activeOpacity={0.9}
                    accessibilityRole="button"
                    accessibilityLabel={`카카오맵에서 ${content.name} 위치 보기`}
                  />
                </MapCard>
                <AddressRow>
                  <AddressText>{content.address}</AddressText>
                  <SmallButton
                    onPress={handleCopyAddress}
                    activeOpacity={0.7}
                    hitSlop={{ top: ADDRESS_TOUCH_EXTRA, bottom: ADDRESS_TOUCH_EXTRA }}
                    accessibilityRole="button"
                  >
                    <Ionicons name="copy-outline" size={13} color={COLORS.ink900} />
                    <SmallButtonLabel>주소 복사</SmallButtonLabel>
                  </SmallButton>
                </AddressRow>
              </Section>

              {onPressNearby && nearbyItems != null && nearbyItems.length > 0 && (
                <Section>
                  <SectionTitle accessibilityRole="header">같이 가기 좋은 근처 장소</SectionTitle>
                  <NearbyRows>
                    {nearbyItems.map((item) => (
                      <NearbyContentCard
                        key={item.contentId}
                        item={item}
                        onPress={() => onPressNearby(item.contentId)}
                      />
                    ))}
                  </NearbyRows>
                </Section>
              )}
            </Sheet>
          </>
        )}
      </ScrollView>

      <TopBar style={{ height: topBarHeight, paddingTop: insets.top }} pointerEvents="box-none">
        {/* 흰 바탕이 됐을 때는 아래로 스크롤된 지도·근처 장소가 앱 바 너머로 눌리지 않게 터치를 막는다. */}
        <TopBarBackground style={barBackgroundStyle} pointerEvents={scrolled ? 'auto' : 'none'} />
        <AppBarRow pointerEvents="box-none">
          <CircleIconButton icon={BACK_ICON} accessibilityLabel="뒤로 가기" onPress={handleBack} />
          {content && (
            <BarTitle
              style={barTitleStyle}
              numberOfLines={1}
              pointerEvents="none"
              importantForAccessibility="no"
              accessibilityElementsHidden
            >
              {content.name}
            </BarTitle>
          )}
          {content && (
            <BarActions>
              {onToggleFavorite && (
                <CircleIconButton
                  icon={favorite ? 'heart' : 'heart-outline'}
                  accessibilityLabel="찜하기"
                  active={favorite}
                  onPress={() => onToggleFavorite(content)}
                />
              )}
              <CircleIconButton
                icon={SHARE_ICON}
                accessibilityLabel="공유하기"
                onPress={handleShare}
              />
            </BarActions>
          )}
        </AppBarRow>
      </TopBar>

      {content && (
        <Dock
          colors={['rgba(255, 255, 255, 0)', COLORS.white]}
          locations={[0, 0.3]}
          style={{ paddingBottom: dockBottom }}
        >
          <DockRow>
            {onToggleBasket &&
              (LIQUID_GLASS && inBasket ? (
                <GlassPressable
                  radius={DOCK_BUTTON_HEIGHT / 2}
                  tint={GLASS_STRONG_TINT}
                  style={GLASS_BASKET_BUTTON}
                  outline={COLORS.lineStrong}
                  outerStyle={GLASS_BASKET_OUTER}
                  fallbackStyle={null}
                  fallbackActiveOpacity={0.85}
                  onPress={handleToggleBasket}
                  accessibilityRole="button"
                  accessibilityState={{ selected: true }}
                >
                  <Ionicons name="checkmark" size={20} color={COLORS.ink900} />
                  <BasketButtonLabel $added>담았어요</BasketButtonLabel>
                </GlassPressable>
              ) : (
                <BasketButton
                  $added={inBasket}
                  onPress={handleToggleBasket}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityState={{ selected: inBasket }}
                  style={LIQUID_GLASS ? GLASS_CTA_SHADOW : undefined}
                >
                  <Ionicons
                    name={inBasket ? 'checkmark' : 'add'}
                    size={20}
                    color={inBasket ? COLORS.ink900 : COLORS.white}
                  />
                  <BasketButtonLabel $added={inBasket}>
                    {inBasket ? '담았어요' : '바구니에 담기'}
                  </BasketButtonLabel>
                </BasketButton>
              ))}
            <CircleIconButton
              icon="navigate-outline"
              accessibilityLabel="길찾기"
              onPress={handleOpenDirections}
              size={DOCK_BUTTON_HEIGHT}
              iconSize={20}
              variant="solid"
            />
          </DockRow>
        </Dock>
      )}
      {toast}
    </Screen>
  );
}
