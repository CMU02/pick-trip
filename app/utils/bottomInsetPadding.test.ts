import { itineraryBarBottomPadding, sheetBottomPadding } from './bottomInsetPadding';

describe('itineraryBarBottomPadding', () => {
  it('흰 바는 플랫폼과 관계없이 안전 영역만큼(최소 8) 띄운다', () => {
    expect(itineraryBarBottomPadding('white', 34, 'ios')).toBe(34);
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
