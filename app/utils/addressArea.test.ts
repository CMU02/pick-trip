import { getAddressArea } from './addressArea';

describe('getAddressArea', () => {
  it('군 다음의 면 이름을 꺼낸다', () => {
    expect(getAddressArea('경상남도 하동군 화개면 쌍계로 15')).toBe('화개면');
  });

  it('시 다음의 읍·동 이름을 꺼낸다', () => {
    expect(getAddressArea('경상북도 영주시 풍기읍 소백로 1')).toBe('풍기읍');
    expect(getAddressArea('경북 영주시 가흥동 123')).toBe('가흥동');
  });

  it('"하동군"처럼 이름에 동이 들어간 군·읍을 헷갈리지 않는다', () => {
    expect(getAddressArea('경남 하동군 하동읍 섬진강대로 2')).toBe('하동읍');
  });

  it('구를 한 번 더 거친 주소도 읽는다', () => {
    expect(getAddressArea('경북 포항시 북구 흥해읍 1')).toBe('흥해읍');
  });

  it('도로명만 있으면 뒤쪽의 건물 동을 잘못 잡지 않고 null을 준다', () => {
    expect(getAddressArea('경북 예천군 용궁로 12 101동')).toBeNull();
  });

  it('시·군·구가 없거나 빈 주소면 null을 준다', () => {
    expect(getAddressArea('')).toBeNull();
    expect(getAddressArea('화개장터')).toBeNull();
  });
});
