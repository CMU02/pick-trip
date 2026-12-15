// biome-ignore-all lint/style/useNamingConvention: react-navigation 화면 이름은 PascalCase 컨벤션을 따른다

import type { NavigatorScreenParams } from '@react-navigation/native';

export type RootStackParamList = {
  Auth: undefined;
  Login: undefined;
  // 스택 화면(지도 홈 등)에서 특정 탭을 열 수 있게 탭 파라미터를 받는다.
  Main: NavigatorScreenParams<MainTabParamList> | undefined;
  MapHome: undefined;
  Itinerary: undefined;
  SavedItinerary: { itineraryId: string };
  SavedTrips: undefined;
  Shared: { token: string };
  Favorites: undefined;
  ContentDetail: { contentId: string };
  AddPlace: { regionIds: string[]; excludeIds: string[] };
  Terms: undefined;
  Privacy: undefined;
};

export type MainTabParamList = {
  Home: undefined;
  // 홈 헤더 검색에서 넘어오면 그 검색어로 목록을 거른 채 연다.
  Explore: { query?: string } | undefined;
  Basket: undefined;
  Profile: undefined;
};
