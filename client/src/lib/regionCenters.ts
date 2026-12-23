import { REGIONS, type Region } from "@/types/region";

const CENTERS: Record<Region, { lat: number; lng: number }> = {
  HADONG: { lat: 35.067, lng: 127.751 },
  YEONGJU: { lat: 36.806, lng: 128.624 },
  YECHEON: { lat: 36.657, lng: 128.452 },
};

/** 지원 지역의 중심 좌표. 핀이 없는 지도의 구도를 잡는 데 쓴다. */
export const REGION_CENTERS = REGIONS.map((region) => CENTERS[region]);
