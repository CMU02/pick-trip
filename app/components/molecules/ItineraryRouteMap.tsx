import { Ionicons } from '@expo/vector-icons';
import { type ComponentRef, useEffect, useMemo, useRef } from 'react';
import { Linking, Text, TouchableOpacity, View } from 'react-native';
import { WebView } from 'react-native-webview';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import { getDayRouteColor } from '../../constants/dayColors';
import { KAKAO_MAP_JS_KEY } from '../../constants/kakao';
import { FONT } from '../../constants/typography';
import type { Content } from '../../types/content';
import type { ItineraryStop } from '../../types/itinerary';
import type { DayRoad, DayRoute } from '../../types/route';
import { computeDayHops } from '../../utils/geoDistance';
import { buildKakaoRouteLink } from '../../utils/kakaoDirectionsLink';
import {
  buildKakaoRouteMapHtml,
  buildRouteMapUpdateScript,
  type RouteMapDay,
} from '../../utils/kakaoMapHtml';
import { pickRoadForStops } from '../../utils/roadPath';

// mapDaysStructural의 한 지점 — 어떤 콘텐츠(contentId)인지도 같이 들고 있어서, 나중에
// distances(구간 거리)를 계산할 때 legs.find(fromContentId)로 짝지을 수 있게 한다.
// HTML에는 좌표만 넘기고(kakaoMapHtml.ts의 RouteMapPoint), contentId는 RN 쪽에만 남긴다.
interface StructuralMapDay extends RouteMapDay {
  contentIds: string[];
}

interface ItineraryRouteMapProps {
  stops: ItineraryStop[];
  contentById: Record<string, Content | undefined>;
  routeByDay: Record<number, DayRoute | null>;
  totalDays: number;
  selectedDay: number;
  // 헤더에 통합된 일차 탭이 선택을 이미 소유하므로, 이 컴포넌트는 그 선택을 그대로
  // 받아서 지도·구간 라벨만 그린다(자체 일차 선택 UI는 두지 않는다).
  dayLabel: string;
  dayDistanceText: string | null;
  // card: 제목·길찾기 줄이 붙은 둥근 지도(저장한 일정). hero: 일정 결과 화면 맨 위를 꽉 채우는
  // 지도 — 제목·여백·모서리 없이 지도만 그린다. 기본값은 card라 기존 화면은 그대로다.
  variant?: 'card' | 'hero';
  // hero일 때 지도 높이
  heroHeight?: number;
  // hero일 때 지도 위·아래에서 다른 요소(상태바·앱 바, 겹쳐 올라오는 시트)에 덮이는 높이.
  // 지점을 화면에 맞출 때 이만큼을 더 비워서 가장 위·아래 핀이 가려지지 않게 한다.
  heroCoveredTop?: number;
  heroCoveredBottom?: number;
}

// 핀 안에 흰 순번이 올라가서 getDayRouteColor(coral500)보다 진한 단계를 쓴다.
const HERO_ROUTE_COLOR = COLORS.coral600;
// hero에서 덮인 영역 바깥으로 핀(지름 24px)이 숨 쉴 여유.
const HERO_FIT_MARGIN = 16;

const Wrapper = styled(View)`
  margin: 12px 20px 0;
`;

const RouteHeadRow = styled(View)`
  flex-direction: row;
  align-items: baseline;
  gap: 9px;
  margin-bottom: 12px;
`;

const RouteHeadTitle = styled(Text)`
  font-size: 16px;
  font-family: ${FONT.bold};
  color: ${COLORS.gray900};
`;

const RouteHeadMeta = styled(Text)`
  font-family: ${FONT.regular};
  font-size: 11.5px;
  color: ${COLORS.gray500};
`;

const MapWrapper = styled(View)`
  width: 100%;
  height: 210px;
  border-radius: 16px;
  overflow: hidden;
  margin-bottom: 10px;
`;

const MapPlaceholder = styled(View)`
  flex: 1;
  align-items: center;
  justify-content: center;
  background-color: ${COLORS.gray50};
  padding: 12px;
`;

const MapPlaceholderText = styled(Text)`
  font-family: ${FONT.regular};
  font-size: 12px;
  color: ${COLORS.gray500};
  text-align: center;
`;

const DirectionsLink = styled(TouchableOpacity)`
  flex-direction: row;
  align-items: center;
  gap: 2px;
  margin-left: auto;
`;

const DirectionsLinkLabel = styled(Text)`
  font-family: ${FONT.bold};
  font-size: 12px;
  color: ${COLORS.coral500};
`;

// 일정 전체 경로를 일차별 색으로 구분해 지도 위에 그린다. 일차 선택은 헤더의 일차 탭이
// 소유하고 있으므로 이 컴포넌트는 selectedDay를 그대로 받아서 반영만 한다(자체 선택
// UI는 두지 않는다 — 같은 선택지가 화면에 두 벌 있는 걸 피한다).
// 실제 표시 값은 routeByDay(useItineraryRoutes)를 우선 쓰고, 아직 조회 전이거나 실패했으면
// 좌표로 즉석에서 계산한 직선거리로 대신 채운다(지도가 빈 채로 보이지 않도록).
export function ItineraryRouteMap({
  stops,
  contentById,
  routeByDay,
  totalDays,
  selectedDay,
  dayLabel,
  dayDistanceText,
  variant = 'card',
  heroHeight = 300,
  heroCoveredTop = 0,
  heroCoveredBottom = 0,
}: ItineraryRouteMapProps) {
  const isHero = variant === 'hero';
  const dayList = Array.from({ length: totalDays }, (_, i) => i + 1);

  // 지도의 뼈대(좌표·색·순서)만 담는다 — routeByDay나 selectedDay는 의도적으로 의존성에서
  // 뺐다. 이 값이 바뀔 때만 WebView에 새 HTML을 넘기고, 나머지(선택된 일차·구간 거리·도로)는
  // injectJavaScript로 이미 그려진 지도를 갱신한다(아래 html/updateScript 참고) — 안 그러면
  // 일차 탭을 누르거나 실도로 거리 조회가 끝날 때마다 WebView가 페이지를 통째로 다시
  // 로드해서(카카오 SDK 재다운로드 + 지도 재초기화) 화면이 깜빡인다.
  const mapDaysStructural = useMemo<StructuralMapDay[]>(() => {
    return dayList
      .map((day): StructuralMapDay | null => {
        const dayStops = stops.filter((stop) => stop.day === day);
        const loadedPoints = dayStops
          .map((stop) => ({ stop, content: contentById[stop.contentId] }))
          .filter(
            (entry): entry is { stop: ItineraryStop; content: Content } => entry.content != null,
          );
        if (loadedPoints.length === 0) return null;

        return {
          dayIndex: day,
          color: isHero ? HERO_ROUTE_COLOR : getDayRouteColor(day),
          contentIds: loadedPoints.map(({ stop }) => stop.contentId),
          points: loadedPoints.map(({ content }) => ({
            latitude: content.latitude,
            longitude: content.longitude,
          })),
        };
      })
      .filter((day): day is StructuralMapDay => day !== null);
  }, [dayList, stops, contentById, isHero]);

  // "<dayIndex>-<그 날 안에서의 지점 순번>" → 다음 지점까지 구간 거리(km). route.legs(ROAD)와
  // computeDayHops(STRAIGHT 폴백) 둘 다 좌표 미상 콘텐츠가 낀 구간은 건너뛰어 배열이
  // 압축되므로, 인덱스로 바로 짝짓지 않고 fromContentId로 이 지점에서 출발하는 구간을
  // 직접 찾는다.
  const distances = useMemo<Record<string, number>>(() => {
    const result: Record<string, number> = {};
    mapDaysStructural.forEach((day) => {
      const dayStops = stops.filter((stop) => stop.day === day.dayIndex);
      const route = routeByDay[day.dayIndex];
      const legs = route?.legs ?? computeDayHops(dayStops, contentById);
      day.contentIds.forEach((contentId, index) => {
        const distanceKm = legs.find((leg) => leg.fromContentId === contentId)?.distanceKm;
        if (typeof distanceKm === 'number') {
          result[`${day.dayIndex}-${index}`] = distanceKm;
        }
      });
    });
    return result;
  }, [mapDaysStructural, stops, contentById, routeByDay]);

  const roads = useMemo<Record<number, DayRoad>>(() => {
    const result: Record<number, DayRoad> = {};
    mapDaysStructural.forEach((day) => {
      const road = pickRoadForStops(routeByDay[day.dayIndex] ?? null, day.contentIds);
      if (road) result[day.dayIndex] = road;
    });
    return result;
  }, [mapDaysStructural, routeByDay]);

  const initialSelectedDayRef = useRef(selectedDay);
  // card는 옵션 없이 예전 그대로(네 방향 24px 여백·줌 컨트롤) 그린다. hero는 위에 뒤로/공유 버튼이
  // 떠 있고 아래를 시트가 덮어서, 그만큼 여백을 더 주고 버튼과 겹치는 줌 컨트롤은 뺀다.
  const html = useMemo(
    () =>
      buildKakaoRouteMapHtml({
        appKey: KAKAO_MAP_JS_KEY ?? '',
        days: mapDaysStructural,
        initialSelectedDayIndex: initialSelectedDayRef.current,
        ...(isHero
          ? {
              fitPadding: {
                top: heroCoveredTop + HERO_FIT_MARGIN,
                bottom: heroCoveredBottom + HERO_FIT_MARGIN,
              },
              showZoomControl: false,
            }
          : {}),
      }),
    [mapDaysStructural, isHero, heroCoveredTop, heroCoveredBottom],
  );

  const webViewRef = useRef<ComponentRef<typeof WebView>>(null);
  const isMapReadyRef = useRef(false);

  // html이 바뀌면(정류지 추가/삭제/순서 변경 등 구조 자체가 바뀐 경우) WebView가 새 페이지를
  // 새로 로드하므로, 그 페이지가 다시 로드 완료될 때까지 준비 안 된 상태로 되돌린다.
  // biome-ignore lint/correctness/useExhaustiveDependencies: html의 값 자체는 안 쓰고, 바뀌었다는 신호로만 쓴다
  useEffect(() => {
    isMapReadyRef.current = false;
  }, [html]);

  const updateScript = buildRouteMapUpdateScript({
    selectedDayIndex: selectedDay,
    distances,
    roads,
  });

  // 선택된 일차나 구간 거리, 도로가 바뀔 때마다 지도를 새로 그리지 않고, 이미 열려있는 WebView에
  // "이 값으로 갱신해줘"만 보낸다. 위 객체들은 렌더마다 새로 만들어져서 내용(문자열)으로
  // 비교해야, 바뀐 것이 없는 렌더에서 좌표 묶음을 다시 보내지 않는다. 지도가 아직 로드
  // 중이면(isMapReadyRef가 false) 여기서 보내봐야 소용없으므로 건너뛴다 — onLoadEnd에서 그
  // 시점의 최신 값을 다시 보낸다.
  useEffect(() => {
    if (!isMapReadyRef.current) return;
    webViewRef.current?.injectJavaScript(updateScript);
  }, [updateScript]);

  const hasRoute = !mapDaysStructural.every((day) => day.points.length < 2);

  if (isHero) {
    // 장소 정보가 아직 오는 중이면 빈 회색 자리만 둔다(화면이 지도 자리를 미리 잡았으므로).
    return (
      <View style={{ height: heroHeight, backgroundColor: COLORS.bgSoft }}>
        {hasRoute && KAKAO_MAP_JS_KEY ? (
          <WebView
            ref={webViewRef}
            originWhitelist={['*']}
            scrollEnabled={false}
            source={{ html }}
            style={{ backgroundColor: COLORS.bgSoft }}
            onLoadEnd={() => {
              isMapReadyRef.current = true;
              webViewRef.current?.injectJavaScript(updateScript);
            }}
          />
        ) : null}
      </View>
    );
  }

  if (!hasRoute) return null;

  // 지금 고른 일차 순서대로 카카오맵 길찾기 링크를 만든다. 좌표를 모르는 콘텐츠는 건너뛴다 —
  // 지도 위 폴리라인(mapDays)과 같은 기준.
  const selectedDayWaypoints = stops
    .filter((stop) => stop.day === selectedDay)
    .map((stop) => contentById[stop.contentId])
    .filter((content): content is Content => content != null)
    .map((content) => ({
      name: content.name,
      latitude: content.latitude,
      longitude: content.longitude,
    }));
  const directionsLink = buildKakaoRouteLink(selectedDayWaypoints);

  return (
    <Wrapper>
      <RouteHeadRow>
        <RouteHeadTitle>{dayLabel} 동선</RouteHeadTitle>
        {dayDistanceText && <RouteHeadMeta>{dayDistanceText}</RouteHeadMeta>}
        {directionsLink && (
          <DirectionsLink onPress={() => Linking.openURL(directionsLink)} activeOpacity={0.7}>
            <DirectionsLinkLabel>길찾기</DirectionsLinkLabel>
            <Ionicons name="arrow-forward" size={12} color={COLORS.coral500} />
          </DirectionsLink>
        )}
      </RouteHeadRow>
      <MapWrapper>
        {KAKAO_MAP_JS_KEY ? (
          <WebView
            ref={webViewRef}
            originWhitelist={['*']}
            scrollEnabled={false}
            source={{ html }}
            onLoadEnd={() => {
              isMapReadyRef.current = true;
              // 로드가 이제 막 끝난 시점이라, 렌더 시점의 최신 값을
              // 곧바로 한 번 보내 지도를 맞춰준다(로드 도중 값이 바뀌었을 수 있으므로).
              webViewRef.current?.injectJavaScript(updateScript);
            }}
          />
        ) : (
          <MapPlaceholder>
            <MapPlaceholderText>
              카카오맵 키가 아직 설정되지 않았어요.{'\n'}
              EXPO_PUBLIC_KAKAO_MAP_JS_KEY를 .env에 추가해주세요.
            </MapPlaceholderText>
          </MapPlaceholder>
        )}
      </MapWrapper>
    </Wrapper>
  );
}
