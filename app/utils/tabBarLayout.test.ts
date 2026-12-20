import { tabBarIcon, tabBarMetrics } from './tabBarLayout';

describe('tabBarMetrics', () => {
  it('Android는 화면 바닥에 붙는 폭 전체 하단 바(높이 80)다', () => {
    expect(tabBarMetrics('android')).toEqual({ height: 80, bottom: 0 });
  });

  it('iOS는 지금처럼 떠 있는 캡슐(높이 63)을 안전 영역 위에 바로 앉힌다', () => {
    expect(tabBarMetrics('ios')).toEqual({ height: 63, bottom: 0 });
  });
});

describe('tabBarIcon', () => {
  it('Android에서 고른 탭은 속이 찬 아이콘을 쓴다', () => {
    expect(tabBarIcon('home', true, 'android')).toBe('home');
    expect(tabBarIcon('explore', true, 'android')).toBe('search');
    expect(tabBarIcon('basket', true, 'android')).toBe('basket');
    expect(tabBarIcon('profile', true, 'android')).toBe('person');
  });

  it('Android에서 고르지 않은 탭은 선 아이콘을 쓴다', () => {
    expect(tabBarIcon('home', false, 'android')).toBe('home-outline');
    expect(tabBarIcon('basket', false, 'android')).toBe('basket-outline');
  });

  it('iOS 캡슐은 고른 탭도 선 아이콘을 쓰고 색과 알약으로만 구분한다', () => {
    expect(tabBarIcon('home', true, 'ios')).toBe('home-outline');
    expect(tabBarIcon('profile', true, 'ios')).toBe('person-outline');
  });
});

describe('tabBarIcon 나머지 경우', () => {
  it('iOS에서 고르지 않은 탭도 선 아이콘이다', () => {
    expect(tabBarIcon('explore', false, 'ios')).toBe('search-outline');
  });

  it('Android·iOS가 아닌 플랫폼은 iOS처럼 선 아이콘과 캡슐 수치를 쓴다', () => {
    expect(tabBarIcon('home', true, 'web')).toBe('home-outline');
    expect(tabBarMetrics('web')).toEqual({ height: 63, bottom: 0 });
  });
});
