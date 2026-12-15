import { describe, expect, it } from 'vitest';
import { buildKakaoRouteMapHtml } from './kakaoMapHtml';

const BASE = {
  appKey: 'test-key',
  days: [
    {
      dayIndex: 1,
      color: '#000000',
      points: [
        { latitude: 35.06, longitude: 127.75 },
        { latitude: 35.07, longitude: 127.76 },
      ],
    },
  ],
  initialSelectedDayIndex: 1,
};

const ZOOM_CONTROL =
  'map.addControl(new kakao.maps.ZoomControl(), kakao.maps.ControlPosition.RIGHT);';

describe('buildKakaoRouteMapHtml', () => {
  it('옵션이 없으면 예전처럼 네 방향 24px 여백과 줌 컨트롤을 쓴다', () => {
    const html = buildKakaoRouteMapHtml(BASE);
    expect(html).toContain('map.setBounds(target, 24);');
    expect(html).toContain(ZOOM_CONTROL);
  });

  it('방향별 여백을 위·오른쪽·아래·왼쪽 순서로 넘기고, 빠진 방향은 24px로 채운다', () => {
    const html = buildKakaoRouteMapHtml({ ...BASE, fitPadding: { top: 139, bottom: 44 } });
    expect(html).toContain('map.setBounds(target, 139, 24, 44, 24);');
    expect(html).not.toContain('map.setBounds(target, 24);');
  });

  it('여백은 0 이상 정수로 맞춘다', () => {
    const html = buildKakaoRouteMapHtml({
      ...BASE,
      fitPadding: { top: 10.6, right: -5, bottom: 0, left: 24 },
    });
    expect(html).toContain('map.setBounds(target, 11, 0, 0, 24);');
  });

  it('숫자가 아니거나 유한하지 않은 여백은 HTML에 넣지 않고 기본값으로 바꾼다', () => {
    const html = buildKakaoRouteMapHtml({
      ...BASE,
      fitPadding: {
        top: Number.NaN,
        right: Number.POSITIVE_INFINITY,
        bottom: '0);alert(1)//' as unknown as number,
        left: 30,
      },
    });
    expect(html).toContain('map.setBounds(target, 24, 24, 24, 30);');
    expect(html).not.toContain('alert(1)');
  });

  it('showZoomControl이 false일 때만 줌 컨트롤을 뺀다', () => {
    expect(buildKakaoRouteMapHtml({ ...BASE, showZoomControl: false })).not.toContain(
      'ZoomControl',
    );
    expect(buildKakaoRouteMapHtml({ ...BASE, showZoomControl: true })).toContain(ZOOM_CONTROL);
  });
});
