import { Platform, Share, type ShareContent, type ShareOptions } from 'react-native';

interface ShareRequest {
  content: ShareContent;
  options: ShareOptions;
}

// 메신저가 링크를 미리보기 카드로 바꿔 보여 주므로 글을 섞지 않고 링크만 보낸다.
// Android의 Share는 url을 버리고 message만 넘기고, iOS는 url로 줘야 글이 아니라
// 링크로 다룬다.
export function toShareRequest(platform: string, title: string, url: string): ShareRequest {
  return platform === 'ios'
    ? { content: { url }, options: { subject: title } }
    : { content: { title, message: url }, options: { dialogTitle: title } };
}

export async function shareItinerary(title: string, url: string): Promise<void> {
  const { content, options } = toShareRequest(Platform.OS, title, url);
  try {
    await Share.share(content, options);
  } catch {
    // 공유 시트 취소/드문 네이티브 오류 — 사용자에게 별도 알릴 필요 없음
  }
}
