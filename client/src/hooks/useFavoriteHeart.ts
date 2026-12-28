"use client";

import { useRouter } from "next/navigation";

import { useAuth } from "@/hooks/useAuth";
import { useFavorites } from "@/hooks/useFavorites";
import { useRoutePathname } from "@/hooks/useRoutePathname";
import { showNotice } from "@/stores/noticeStore";
import type { Content } from "@/types/content";

// 콘텐츠 카드/상세의 찜 하트 상태와 토글 동작을 한곳에 모은 얇은 훅.
// 비로그인 상태에서는 로컬 찜 데이터를 무시하고 하트를 항상 비활성으로 두며,
// 클릭하면 로그인으로 유도한다.
export function useFavoriteHeart(content: Content) {
  const { status } = useAuth();
  const { items, add, remove, isFavoritePending } = useFavorites();
  const router = useRouter();
  const pathname = useRoutePathname();

  const authed = status === "authenticated";
  // isFavorited(id) 같은 store 함수를 렌더 중 직접 호출하면 React Compiler가
  // 순수 함수로 오인해 상태 변경 시 재계산을 건너뛴다. items 배열을 직접
  // 구독한 값으로 계산해야 한다(ContentCardActions의 기존 주석 참고).
  const active = authed && items.some((c) => c.id === content.id);
  // 찜 추가/제거 요청이 아직 끝나지 않은 동안 중복 클릭으로 요청이 겹치지
  // 않도록 소비처(버튼)가 disabled 처리에 쓸 수 있게 노출한다.
  // isFavoritePending은 이 훅을 호출하는 컴포넌트 인스턴스가 아니라
  // 전역 뮤테이션 캐시를 기준으로 판단한다(useFavorites 참고) — 같은
  // 콘텐츠의 하트가 언마운트·리마운트돼도(페이지 이동 후 복귀 등) 이전
  // 요청이 서버에 여전히 진행 중이면 새 인스턴스도 pending을 true로 본다.
  const pending = isFavoritePending(content.id);

  function toggle() {
    // 확인이 늦어지는 회원을 로그인 화면으로 보내지 않는다.
    if (status === "loading") {
      showNotice("로그인 상태를 확인하고 있어요. 잠시 후 다시 눌러 주세요.");
      return;
    }
    if (!authed) {
      // 고른 지역·날짜·동행은 쿼리에 있다. 버리면 로그인하고 돌아와 다시 골라야 한다.
      const next = `${pathname}${window.location.search}`;
      router.push(`/login?next=${encodeURIComponent(next)}`);
      return;
    }
    if (pending) return;
    if (active) {
      remove(content.id);
    } else {
      add(content);
    }
  }

  return { active, toggle, pending };
}
