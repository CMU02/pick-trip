import { describe, expect, it, vi } from 'vitest';
import type { ReportResult } from './reportService';
import { createReportSheet } from './reportSheet';

vi.mock('./reportService', () => ({ sendReport: vi.fn() }));

function setup() {
  const finishes: ((result: ReportResult) => void)[] = [];
  const send = vi.fn(
    () =>
      new Promise<ReportResult>((resolve) => {
        finishes.push(resolve);
      }),
  );
  const sheet = createReportSheet(send);
  const onReported = vi.fn();
  const subject = {
    target: 'DAMI_REPLY',
    content: '답',
    question: '질문',
    onReported,
  } as const;
  const finish = async (result: ReportResult) => {
    finishes.shift()?.(result);
    await new Promise((resolve) => setTimeout(resolve, 0));
  };
  return { sheet, send, onReported, subject, finish };
}

describe('신고 창', () => {
  it('사유를 고르기 전에는 보내지 않는다', () => {
    const { sheet, send, subject } = setup();
    sheet.open(subject);
    expect(sheet.getState()).toMatchObject({ open: true, reason: null, status: 'editing' });
    sheet.submit();
    expect(send).not.toHaveBeenCalled();
    expect(sheet.getState().status).toBe('editing');
  });

  it('연달아 눌러도 한 번만 보내고, 보내는 중에는 닫히거나 바뀌지 않는다', async () => {
    const { sheet, send, subject, finish, onReported } = setup();
    sheet.open(subject);
    sheet.pickReason('OFFENSIVE');
    sheet.writeDetail('이상해요');
    sheet.submit();
    sheet.submit();
    sheet.close();
    sheet.pickReason('OTHER');
    sheet.writeDetail('');
    sheet.open({ ...subject, content: '다른 답' });
    expect(sheet.getState()).toMatchObject({
      open: true,
      reason: 'OFFENSIVE',
      detail: '이상해요',
      status: 'sending',
    });
    await finish('sent');
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith({
      target: 'DAMI_REPLY',
      content: '답',
      question: '질문',
      reason: 'OFFENSIVE',
      detail: '이상해요',
    });
    expect(onReported).toHaveBeenCalledTimes(1);
    expect(sheet.getState()).toMatchObject({
      open: false,
      notice: { text: '신고했어요. 확인하고 고칠게요.' },
    });
  });

  it.each([
    ['failed', '보내지 못했어요. 다시 눌러 주세요'],
    ['limited', '오늘은 더 신고할 수 없어요. 내일 다시 시도해 주세요'],
  ] as const)('%s면 적은 내용을 두고 알린 뒤 다시 보낼 수 있다', async (result, message) => {
    const { sheet, send, subject, finish, onReported } = setup();
    sheet.open(subject);
    sheet.pickReason('DANGEROUS');
    sheet.writeDetail('위험해요');
    sheet.submit();
    await finish(result);
    expect(sheet.getState()).toMatchObject({
      open: true,
      reason: 'DANGEROUS',
      detail: '위험해요',
      status: result,
    });
    expect(sheet.errorText()).toBe(message);
    expect(onReported).not.toHaveBeenCalled();
    sheet.submit();
    expect(sheet.getState().status).toBe('sending');
    expect(sheet.errorText()).toBeNull();
    await finish('sent');
    expect(send).toHaveBeenCalledTimes(2);
    expect(onReported).toHaveBeenCalledTimes(1);
  });

  it('닫았다 다시 열면 새로 쓴다', () => {
    const { sheet, subject } = setup();
    sheet.open(subject);
    sheet.pickReason('OTHER');
    sheet.writeDetail('글');
    sheet.close();
    expect(sheet.getState().open).toBe(false);
    sheet.open(subject);
    expect(sheet.getState()).toMatchObject({ reason: null, detail: '', status: 'editing' });
  });

  it('같은 안내도 누를 때마다 다시 알린다', () => {
    const { sheet } = setup();
    sheet.notify('이미 신고한 답이에요.');
    const first = sheet.getState().notice;
    sheet.notify('이미 신고한 답이에요.');
    expect(sheet.getState().notice).not.toBe(first);
    expect(sheet.getState().notice?.text).toBe('이미 신고한 답이에요.');
  });
});
