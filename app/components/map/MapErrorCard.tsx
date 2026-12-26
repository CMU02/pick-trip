import { MapCard, MapCardActions, MapCardButton, MapCardHeading } from './MapCard';

interface MapErrorCardProps {
  // 지도를 새로 띄운다.
  onRetry: () => void;
  // 탐색 탭의 목록으로 간다.
  onBrowse: () => void;
}

export const MAP_ERROR_TITLE = '지도를 불러오지 못했어요';

// 카카오맵을 못 받았을 때 빈 지도 대신 요약 자리에 보여 준다.
export function MapErrorCard({ onRetry, onBrowse }: MapErrorCardProps) {
  return (
    <MapCard>
      <MapCardHeading
        mood="sad"
        title={MAP_ERROR_TITLE}
        sub="담이에게 묻는 것은 그대로 할 수 있어요"
      />
      <MapCardActions>
        <MapCardButton label="다시 불러오기" primary onPress={onRetry} />
        <MapCardButton label="목록으로 보기" onPress={onBrowse} />
      </MapCardActions>
    </MapCard>
  );
}
