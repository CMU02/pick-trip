import { isValidKoreaCoord } from "@/lib/geo";
import { SITE_URL } from "@/lib/site";
import type { ContentDetail } from "@/types/content";

// 콘텐츠 상세의 JSON-LD.
//
// 카페도 FOOD로 분류돼 있어 Restaurant로 좁히지 않는다. 축제는 Event에 필수인
// 시작일이 응답에 없어 TouristAttraction으로 둔다.
//
// operatingHours·closedDay를 openingHours로 넣지 않는 이유: TourAPI 원본이
// "연중무휴", "09:00~18:00 (동절기 17:00)" 같은 자유 텍스트라 schema.org가
// 요구하는 형식(Mo-Su 09:00-18:00)으로 신뢰할 만하게 변환할 수 없다. 잘못된
// 값을 넣느니 빼는 쪽이 낫다.
export function buildContentJsonLd(content: ContentDetail) {
  const url = new URL(`/contents/${content.id}`, SITE_URL).toString();

  // imageUrls에는 대표 사진이 빠져 있다.
  const images = [
    ...(content.imageUrl ? [content.imageUrl] : []),
    ...content.imageUrls,
  ];

  const summary = content.summary?.replace(/\s+/g, " ").trim();

  return {
    "@context": "https://schema.org",
    "@type":
      content.category === "FOOD" ? "FoodEstablishment" : "TouristAttraction",
    "@id": url,
    url,
    name: content.name,
    ...(summary ? { description: summary } : {}),
    ...(images.length > 0 ? { image: images } : {}),
    ...(content.address
      ? {
          address: {
            "@type": "PostalAddress",
            streetAddress: content.address,
            addressCountry: "KR",
          },
        }
      : {}),
    // 백엔드가 TourAPI 좌표를 못 채우면 0이 온다. 아프리카 앞바다 좌표를
    // 구조화 데이터로 내보내지 않도록 지도와 같은 관문을 쓴다.
    ...(isValidKoreaCoord(content.latitude, content.longitude)
      ? {
          geo: {
            "@type": "GeoCoordinates",
            latitude: content.latitude,
            longitude: content.longitude,
          },
        }
      : {}),
    // 주차 가능 여부는 아는 경우에만 넣는다. null은 "모름"이지 "없음"이 아니다.
    ...(content.parking !== null
      ? {
          amenityFeature: {
            "@type": "LocationFeatureSpecification",
            name: "주차",
            value: content.parking,
          },
        }
      : {}),
  };
}
