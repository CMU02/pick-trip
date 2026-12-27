import { describe, expect, it } from 'vitest';
import { withEulReul, withEunNeun, withRo } from './josa';

describe('withRo', () => {
  it('받침이 없으면 로를 붙인다', () => {
    expect(withRo('꼭 가기')).toBe('꼭 가기로');
  });

  it('ㄹ 받침이면 로를 붙인다', () => {
    expect(withRo('서울')).toBe('서울로');
  });

  it('그 밖의 받침이면 으로를 붙인다', () => {
    expect(withRo('가면 좋음')).toBe('가면 좋음으로');
  });

  // 한글이 아닌 글자로 끝나면 받침을 알 수 없다. 어색해도 깨지지는 않아야 한다.
  it('한글이 아닌 글자로 끝나면 로를 붙인다', () => {
    expect(withRo('AI')).toBe('AI로');
    expect(withRo('')).toBe('로');
  });
});

describe('withEulReul', () => {
  it('받침이 있으면 을을 붙인다', () => {
    expect(withEulReul('부석사 무량수전')).toBe('부석사 무량수전을');
  });

  it('받침이 없으면 를을 붙인다', () => {
    expect(withEulReul('쌍계사')).toBe('쌍계사를');
  });

  it('한글이 아닌 글자로 끝나면 를을 붙인다', () => {
    expect(withEulReul('카페 B')).toBe('카페 B를');
    expect(withEulReul('')).toBe('를');
  });
});

it('withEunNeun은 받침이 있으면 은, 없으면 는을 붙인다', () => {
  expect(withEunNeun('하동')).toBe('하동은');
  expect(withEunNeun('영주')).toBe('영주는');
});

describe('이름이 괄호나 문장부호로 끝나면 그 앞 글자를 본다', () => {
  it.each([
    ['부석사 [유네스코 세계유산]', '을', '으로', '은'],
    ['덕산서원(영주)', '를', '로', '는'],
    ['소수서원 (영주) ', '를', '로', '는'],
    ['카페 “봄”', '을', '으로', '은'],
    ['전망대(서울)', '을', '로', '은'],
    ['찻집, 산.', '을', '으로', '은'],
    ['카페(B)', '를', '로', '는'],
    ['카페 24', '를', '로', '는'],
    ['[]', '를', '로', '는'],
  ])('%s', (name, eulReul, ro, eunNeun) => {
    expect(withEulReul(name)).toBe(`${name}${eulReul}`);
    expect(withRo(name)).toBe(`${name}${ro}`);
    expect(withEunNeun(name)).toBe(`${name}${eunNeun}`);
  });
});
