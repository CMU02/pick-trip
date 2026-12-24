import { describe, expect, it } from 'vitest';
import { PRIVACY_CHANGE_NOTICE } from './legalDocuments';

describe('개인정보처리방침 변경 안내', () => {
  // 방침 10조: 변경은 시행 7일 전부터 알린다. 시행일이 되면 9조의 주소를 바꾸고 안내와 이 테스트를 지운다.
  it('새 문의 이메일과 시행일을 알린다', () => {
    expect(PRIVACY_CHANGE_NOTICE).toContain('2027년 1월 4일부터');
    expect(PRIVACY_CHANGE_NOTICE).toContain('support@pick-trip.app으로 바뀝니다');
  });
});
