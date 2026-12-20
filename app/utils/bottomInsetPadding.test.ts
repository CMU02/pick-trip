import {
  detailDockBottom,
  itineraryBarBottomPadding,
  itineraryGlassBarEstimate,
  mapFitBottom,
  mapLayerBottom,
  sheetBottomPadding,
} from './bottomInsetPadding';

describe('itineraryBarBottomPadding', () => {
  it('흰 바는 iOS에서 안전 영역만큼(최소 8) 띄운다', () => {
    expect(itineraryBarBottomPadding('white', 34, 'ios')).toBe(34);
    expect(itineraryBarBottomPadding('white', 0, 'ios')).toBe(8);
  });

  it('흰 바는 Android에서 시스템 버튼(48) 위로 8만큼 더 띄운다(버튼이 바 경계에 붙지 않게)', () => {
    expect(itineraryBarBottomPadding('white', 48, 'android')).toBe(56);
    expect(itineraryBarBottomPadding('white', 0, 'android')).toBe(8);
  });

  it('회색 바는 iOS에서 기존 고정 28을 유지한다', () => {
    expect(itineraryBarBottomPadding('gray', 34, 'ios')).toBe(28);
  });

  it('회색 바는 Android에서 시스템 버튼(48) 위로 12만큼 더 띄운다', () => {
    expect(itineraryBarBottomPadding('gray', 48, 'android')).toBe(60);
  });

  it('회색 바는 Android 제스처 막대처럼 얇은 안전 영역에서도 최소 28은 둔다', () => {
    expect(itineraryBarBottomPadding('gray', 0, 'android')).toBe(28);
  });
});

describe('sheetBottomPadding', () => {
  it('iOS 바닥 시트는 기존 고정 40을 유지한다', () => {
    expect(sheetBottomPadding(34, 'ios')).toBe(40);
  });

  it('Android 바닥 시트는 시스템 버튼(48) 위로 20만큼 띄운다', () => {
    expect(sheetBottomPadding(48, 'android')).toBe(68);
  });

  it('Android 바닥 시트는 안전 영역이 얇아도 최소 40은 둔다', () => {
    expect(sheetBottomPadding(0, 'android')).toBe(40);
  });
});

describe('itineraryGlassBarEstimate', () => {
  it('유리 일정 하단 바는 위 페이드 18 + 버튼 52 + 아래 여백이다(홈 인디케이터 34)', () => {
    expect(itineraryGlassBarEstimate(34, 'ios')).toBe(18 + 52 + 34);
  });

  it('홈 인디케이터가 없는 기기는 아래 여백 최소 8을 쓴다', () => {
    expect(itineraryGlassBarEstimate(0, 'ios')).toBe(18 + 52 + 8);
  });
});

describe('mapLayerBottom', () => {
  it('Android에서는 지도를 3버튼 바 위에서 끝낸다(지도·로고가 시스템 버튼 뒤에 겹치지 않게)', () => {
    expect(mapLayerBottom(48, 'android')).toBe(48);
    expect(mapLayerBottom(24, 'android')).toBe(24);
    expect(mapLayerBottom(0, 'android')).toBe(0);
  });

  it('iOS는 지도를 화면 맨 아래(홈 인디케이터 뒤)까지 깐다', () => {
    expect(mapLayerBottom(34, 'ios')).toBe(0);
  });
});

describe('detailDockBottom', () => {
  it('iOS는 안전 영역만큼(최소 14) 띄운다', () => {
    expect(detailDockBottom(34, 'ios')).toBe(34);
    expect(detailDockBottom(0, 'ios')).toBe(14);
  });

  it('Android는 3버튼 바(48) 위로 8을 더 띄운다(버튼이 바 경계에 붙지 않게)', () => {
    expect(detailDockBottom(48, 'android')).toBe(56);
    expect(detailDockBottom(24, 'android')).toBe(32);
    expect(detailDockBottom(0, 'android')).toBe(14);
  });
});

describe('mapFitBottom', () => {
  it('Android는 지도가 이미 3버튼 바 위에서 끝나므로 기본 여백만 둔다', () => {
    expect(mapFitBottom(48, 'android', 330)).toBe(330);
    expect(mapFitBottom(24, 'android', 330)).toBe(330);
    expect(mapFitBottom(0, 'android', 330)).toBe(330);
  });

  it('iOS는 지도가 홈 인디케이터 뒤까지 깔리므로 안전 영역을 더한다', () => {
    expect(mapFitBottom(34, 'ios', 330)).toBe(364);
    expect(mapFitBottom(0, 'ios', 330)).toBe(330);
  });
});
