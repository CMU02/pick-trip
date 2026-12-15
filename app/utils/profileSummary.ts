import { COMPANIONS, STYLE_OPTIONS } from '../constants/companions';
import { REGIONS } from '../constants/regions';
import type { SavedItinerarySummary } from '../services/itineraryHistoryStorage';
import type { CompanionType, StylePreference } from '../types/companion';
import { getTripBadge } from './itineraryHistory';
import { addDays, fromDateString } from './tripDate';

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

function startOfDay(date: Date): Date {
  const next = new Date(date);
  next.setHours(0, 0, 0, 0);
  return next;
}

// 오늘부터 여행 시작일까지 남은 날 수. 오늘이면 0, 지났으면 음수.
// 일광 절약 시간으로 하루가 23·25시간이 되는 날이 있어 반올림한다.
export function getDaysUntil(travelDate: string, today: Date): number {
  const start = startOfDay(fromDateString(travelDate));
  return Math.round((start.getTime() - startOfDay(today).getTime()) / DAY_MS);
}

export interface UpcomingTrip {
  trip: SavedItinerarySummary;
  // 오늘부터 출발일까지 남은 날 수(0 = 오늘 출발, 음수 = 이미 출발해 여행 중)
  daysUntil: number;
  // 카드 뱃지 문구("D-9", "D-DAY", "여행 중"). 저장한 일정 카드와 같은 getTripBadge 표기다.
  label: string;
}

// "내 정보"의 "다가오는 여행" 카드에 올릴 일정 하나를 고른다. 끝나지 않은 일정만 고르는데, 그
// 기준은 저장한 일정 카드 뱃지(utils/itineraryHistory.ts getTripBadge)와 같다. 그래서 오늘
// 출발하는 여행과, 이미 출발했지만 duration으로 구한 종료일이 오늘 이후인 여행 중 일정도 포함한다.
// 날짜를 아직 안 정한 일정은 뺀다.
//
// 출발일이 이른 일정을 고르므로 여행 중 일정이 있으면 그것이, 없으면 가장 가까운 미래 일정이
// 먼저다. 여행 중 일정이 여럿이면 먼저 출발한 것을, 출발일이 같으면 목록에서 앞에 있는 일정을 고른다.
export function pickUpcomingTrip(
  history: SavedItinerarySummary[],
  today: Date,
): UpcomingTrip | null {
  let picked: UpcomingTrip | null = null;
  for (const trip of history) {
    const badge = getTripBadge(trip.travelDate, trip.duration, today);
    if (!trip.travelDate || !badge || badge.tone === 'past') continue;
    const daysUntil = getDaysUntil(trip.travelDate, today);
    if (picked && daysUntil >= picked.daysUntil) continue;
    picked = { trip, daysUntil, label: badge.label };
  }
  return picked;
}

function formatMonthDay(date: Date): string {
  return `${date.getMonth() + 1}.${date.getDate()}`;
}

function formatMonthDayWeekday(date: Date): string {
  return `${formatMonthDay(date)}(${WEEKDAYS[date.getDay()]})`;
}

// "12.20(일) – 12.21(월)". 당일치기나 기간을 모르면 시작일만 쓴다. duration은 박 수다.
export function formatTripDateRange(travelDate: string, duration: number | null): string {
  const start = fromDateString(travelDate);
  if (!duration || duration <= 0) return formatMonthDayWeekday(start);
  return `${formatMonthDayWeekday(start)} – ${formatMonthDayWeekday(addDays(start, duration))}`;
}

export function formatDurationLabel(nights: number): string {
  return nights > 0 ? `${nights}박 ${nights + 1}일` : '당일치기';
}

function getRegionName(regionId: string): string | undefined {
  return REGIONS.find((region) => region.id === regionId)?.name;
}

// "다가오는 여행" 카드의 부제: "12.20(일) – 12.21(월) · 하동".
export function formatUpcomingTripMeta(summary: SavedItinerarySummary): string {
  const parts: string[] = [];
  if (summary.travelDate) parts.push(formatTripDateRange(summary.travelDate, summary.duration));
  const regionName = getRegionName(summary.region);
  if (regionName) parts.push(regionName);
  return parts.join(' · ');
}

// 저장한 일정 가로 카드의 부제: "하동 · 12.20 · 1박 2일". 날짜·기간이 없으면 그 칸을 뺀다.
export function formatSavedTripMeta(summary: SavedItinerarySummary): string {
  const parts: string[] = [];
  const regionName = getRegionName(summary.region);
  if (regionName) parts.push(regionName);
  if (summary.travelDate) parts.push(formatMonthDay(fromDateString(summary.travelDate)));
  if (summary.duration !== null) parts.push(formatDurationLabel(summary.duration));
  return parts.join(' · ');
}

const FAVORITE_NAME_COUNT = 2;

// 찜한 장소 줄의 부제. 불러온 이름이 있으면 "쌍계사, 최참판댁 외 4곳", 아직 못 불러왔으면
// 개수만 쓴다. names는 찜 목록 앞쪽부터 불러온 장소 이름이다.
export function formatFavoriteSummary(names: string[], total: number): string {
  if (total <= 0) return '아직 찜한 장소가 없어요';
  const shown = names.slice(0, Math.min(FAVORITE_NAME_COUNT, total));
  if (shown.length === 0) return `${total}곳`;
  const rest = total - shown.length;
  const joined = shown.join(', ');
  return rest > 0 ? `${joined} 외 ${rest}곳` : joined;
}

// 접힌 "여행 취향" 카드에 한 줄로 보여 줄 고른 값. 동행 → 스타일 → 지역 순서로 칩 순서를 따른다.
export function formatPreferenceSummary(
  companion: CompanionType | null,
  stylePrefs: StylePreference[],
  regionIds: string[],
): string {
  const labels = [
    ...COMPANIONS.filter((option) => option.id === companion).map((option) => option.label),
    ...STYLE_OPTIONS.filter((option) => stylePrefs.includes(option.id)).map(
      (option) => option.label,
    ),
    ...REGIONS.filter((region) => regionIds.includes(region.id)).map((region) => region.name),
  ];
  return labels.length > 0 ? labels.join(' · ') : '아직 고른 취향이 없어요';
}
