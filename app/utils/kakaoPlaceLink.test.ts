import { buildKakaoDirectionsToLink, buildKakaoMapLink } from './kakaoPlaceLink';

const place = { name: '화개장터', latitude: 35.0673, longitude: 127.7514 };

describe('buildKakaoMapLink', () => {
  it('장소 위치 보기 링크를 만든다', () => {
    expect(decodeURIComponent(buildKakaoMapLink(place))).toBe(
      'https://map.kakao.com/link/map/화개장터,35.0673,127.7514',
    );
  });
});

describe('buildKakaoDirectionsToLink', () => {
  it('이 장소를 도착지로 하는 길찾기 링크를 만든다', () => {
    expect(decodeURIComponent(buildKakaoDirectionsToLink(place))).toBe(
      'https://map.kakao.com/link/to/화개장터,35.0673,127.7514',
    );
  });

  it('이름의 쉼표·슬래시는 인코딩해 경로 구분자와 겹치지 않게 한다', () => {
    expect(buildKakaoDirectionsToLink({ name: 'A/B,C', latitude: 35, longitude: 127 })).toBe(
      'https://map.kakao.com/link/to/A%2FB%2CC,35,127',
    );
  });
});
