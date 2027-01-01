import { useEffect, useState } from 'react';
import { getPrivacyDocument, PRIVACY_REVISION_AT } from '../constants/legalDocuments';
import { LegalDocumentScreen } from './LegalDocumentScreen';

// 개인정보처리방침. 내 정보와 AI 동의 창이 함께 쓴다.
export function PrivacyPolicyScreen() {
  const [now, setNow] = useState(() => Date.now());

  // 화면을 열어 둔 채 시행 시각을 넘겨도 새 방침으로 바뀌게 한다. 타이머가 조금 일찍 울려도 시각을 넘기도록 1초 늦춘다.
  useEffect(() => {
    if (now >= PRIVACY_REVISION_AT) return;
    const remaining = Math.max(0, PRIVACY_REVISION_AT - Date.now());
    // setTimeout은 약 24일을 넘으면 바로 울린다. 시계가 많이 늦은 기기에서 쉬지 않고 돌지 않게 하루씩 기다린다.
    const delay = Math.min(remaining + 1000, 24 * 60 * 60 * 1000);
    const timer = setTimeout(() => setNow(Date.now()), delay);
    return () => clearTimeout(timer);
  }, [now]);

  return <LegalDocumentScreen {...getPrivacyDocument(now)} />;
}
