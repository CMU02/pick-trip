import { describe, expect, it } from 'vitest';
import { buildKakaoMapHomeHtml, parseMapHomeMessage } from './kakaoMapHomeHtml';

describe('buildKakaoMapHomeHtml', () => {
  it('장소 이름에 </script>가 있어도 스크립트를 끊지 않게 이스케이프한다', () => {
    const html = buildKakaoMapHomeHtml({
      appKey: 'test-key',
      places: [
        {
          id: '1',
          name: '</script><b>쌍계사',
          category: 'culture',
          latitude: 35.23,
          longitude: 127.65,
        },
      ],
    });
    expect(html).not.toContain('</script><b>');
    expect(html).toContain('\\u003c/script>');
    expect(html).toContain('appkey=test-key');
  });
});

describe('buildKakaoMapHomeHtml 여백', () => {
  it('장소를 맞출 때 위·아래 여백을 지도 위에 뜬 요소 높이만큼 준다', () => {
    const html = buildKakaoMapHomeHtml({
      appKey: 'k',
      places: [],
      fitPadding: { top: 180.4, bottom: 364 },
    });
    expect(html).toContain('map.setBounds(bounds, 180, 48, 364, 48)');
  });
});

describe('buildKakaoMapHomeHtml 색', () => {
  it('지도 타일에 색을 바꾸는 필터를 걸지 않아 카카오맵 기본 색으로 보인다', () => {
    expect(buildKakaoMapHomeHtml({ appKey: 'k', places: [] })).not.toMatch(/filter\s*:/);
  });
});

describe('parseMapHomeMessage', () => {
  it('핀 선택 메시지를 읽는다', () => {
    expect(parseMapHomeMessage('{"type":"select","id":"126"}')).toEqual({
      type: 'select',
      id: '126',
    });
  });

  it('지도 범위 메시지를 읽는다', () => {
    expect(
      parseMapHomeMessage('{"type":"bounds","south":35,"west":127,"north":36,"east":128}'),
    ).toEqual({ type: 'bounds', south: 35, west: 127, north: 36, east: 128 });
  });

  it('깨진 JSON이나 모르는 모양은 무시한다', () => {
    expect(parseMapHomeMessage('not json')).toBeNull();
    expect(parseMapHomeMessage('null')).toBeNull();
    expect(parseMapHomeMessage('{"type":"select","id":3}')).toBeNull();
    expect(parseMapHomeMessage('{"type":"bounds","south":"35"}')).toBeNull();
  });
});
