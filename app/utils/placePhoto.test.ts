import { describe, expect, it } from 'vitest';
import type { ContentCategory } from '../types/content';
import { placePhotoIcon, placePhotoIconSize, placePhotoView, toPhotoUrl } from './placePhoto';

describe('toPhotoUrl', () => {
  it('visitkorea.or.kr의 http 주소를 https로 바꾼다', () => {
    expect(toPhotoUrl('http://tong.visitkorea.or.kr/cms/a.jpg')).toBe(
      'https://tong.visitkorea.or.kr/cms/a.jpg',
    );
    expect(toPhotoUrl('HTTP://Tong.VisitKorea.or.kr/cms/a.JPG')).toBe(
      'https://Tong.VisitKorea.or.kr/cms/a.JPG',
    );
    expect(toPhotoUrl('http://visitkorea.or.kr/a.jpg')).toBe('https://visitkorea.or.kr/a.jpg');
  });

  it('이미 https이거나 다른 곳의 주소는 그대로 둔다', () => {
    for (const url of [
      'https://tong.visitkorea.or.kr/a.jpg',
      'http://example.com/a.jpg',
      'http://notvisitkorea.or.kr/a.jpg',
      'http://visitkorea.or.kr.example.com/a.jpg',
      'http://example.com/?u=http://tong.visitkorea.or.kr/a.jpg',
      'http://tong.visitkorea.or.kr:8080/a.jpg',
    ]) {
      expect(toPhotoUrl(url)).toBe(url);
    }
  });

  it('없거나 비었거나 공백뿐이면 null이고, 앞뒤 공백은 뗀다', () => {
    expect(toPhotoUrl(null)).toBeNull();
    expect(toPhotoUrl(undefined)).toBeNull();
    expect(toPhotoUrl('')).toBeNull();
    expect(toPhotoUrl('  ')).toBeNull();
    expect(toPhotoUrl(' http://tong.visitkorea.or.kr/a.jpg ')).toBe(
      'https://tong.visitkorea.or.kr/a.jpg',
    );
  });
});

describe('placePhotoView', () => {
  it('주소가 있으면 사진을, 없거나 비면 분류 그림을 보여 준다', () => {
    expect(placePhotoView('https://a/1.jpg', null)).toEqual({
      kind: 'photo',
      uri: 'https://a/1.jpg',
    });
    for (const uri of [null, '', '  ']) {
      expect(placePhotoView(uri, null)).toEqual({ kind: 'placeholder' });
    }
  });

  it('사진이 있는지 아직 모르면 분류 그림을 먼저 보이지 않는다', () => {
    expect(placePhotoView(undefined, null)).toEqual({ kind: 'pending' });
  });

  it('실패한 주소는 분류 그림으로, 주소가 바뀌면 다시 사진으로 그린다', () => {
    expect(placePhotoView('https://a/1.jpg', 'https://a/1.jpg')).toEqual({ kind: 'placeholder' });
    expect(placePhotoView('https://a/2.jpg', 'https://a/1.jpg')).toEqual({
      kind: 'photo',
      uri: 'https://a/2.jpg',
    });
  });
});

describe('placePhotoIcon', () => {
  it('분류 아이콘을 쓰고, 분류를 모르면 공통 아이콘을 쓴다', () => {
    expect(placePhotoIcon('food')).toBe('restaurant-outline');
    expect(placePhotoIcon(undefined)).toBe('location-outline');
    expect(placePhotoIcon('course' as ContentCategory)).toBe('location-outline');
  });
});

describe('placePhotoIconSize', () => {
  it('칸의 짧은 변에 비례하고 큰 칸에서는 더 커지지 않는다', () => {
    expect(placePhotoIconSize(28, 28)).toBe(11);
    expect(placePhotoIconSize(50, 50)).toBe(20);
    expect(placePhotoIconSize('100%', 84)).toBe(34);
    expect(placePhotoIconSize(272, 190)).toBe(64);
    expect(placePhotoIconSize(390, 360)).toBe(64);
  });
});
