// 로그인한 화면 틀을 첫 그리기부터 고르기 위한 표시. 세션은 서버에 물어봐야 알 수
// 있어, 지난번 결과를 브라우저에 남겨 둔다. 화면을 고르는 데만 쓰고 권한 판단에는
// 쓰지 않는다.
export const MEMBER_HOME = "/dashboard";
export const MEMBER_HINT_KEY = "pick-trip:member";
export const LOGIN_PENDING_KEY = "pick-trip:login-pending";
export const SIDEBAR_KEY = "pick-trip:sidebar";
// 바구니 화면의 지도. 768px 이상에서 고른 "folded"나 "open"만 남긴다(useMapFold).
export const BASKET_MAP_KEY = "pick-trip:basket-map";
// 탐색 화면의 지도. 규칙은 바구니와 같다.
export const EXPLORE_MAP_KEY = "pick-trip:explore-map";
// 이 탭에서 보던 대화. 값은 { owner, id, isReopened }이고 owner는 회원 uid나 null이다.
export const TALK_CURRENT_KEY = "pick-trip-talk-current";

// 저장소를 막아 둔 브라우저에서는 표시 없이 지금까지처럼 동작한다.
function ignoreStorageError(run: () => void) {
  try {
    run();
  } catch {}
}

// uid를 남기는 것은 다른 탭이나 뒤로 가기로 되살아난 화면이 다른 회원의 것인지
// 알기 위해서다. 바구니의 주인 표시와 같은 값이다.
export function saveMemberHint(uid: string | null) {
  ignoreStorageError(() => {
    if (uid) localStorage.setItem(MEMBER_HINT_KEY, uid);
    else localStorage.removeItem(MEMBER_HINT_KEY);
  });
}

export function readMemberHint(): string | null {
  try {
    return localStorage.getItem(MEMBER_HINT_KEY);
  } catch {
    return null;
  }
}

// 로그인하고 돌아온 첫 화면에는 아직 표시가 없다. 로그인하러 떠날 때 남겨 두고,
// 돌아온 화면의 스크립트가 한 번 쓰고 지운다.
export function markLoginPending() {
  ignoreStorageError(() => sessionStorage.setItem(LOGIN_PENDING_KEY, "1"));
}

export function clearLoginPending() {
  ignoreStorageError(() => sessionStorage.removeItem(LOGIN_PENDING_KEY));
}

const js = JSON.stringify;

// <head>에서 첫 그리기 전에 실행된다. 번들을 거치지 않으므로 옛 문법으로 쓴다.
// "/"에서는 바로 홈으로 옮기므로, 로그인하러 떠난 표시는 홈이 쓰도록 남긴다.
// 보던 대화가 있으면 data-talk을 붙여 대화 패널 자리를 잡아 둔다. 다른 사람의 대화면
// 열리지 않으므로 주인을 견준다. 기록이 깨졌으면 여기서 멈추므로 맨 뒤에 둔다.
// 바구니, 탐색, 상세의 지도를 접었는지는 저장소가 막혀 멈춰도 정해지도록 맨 앞에 둔다.
export const PRE_PAINT_SCRIPT = `(function(){try{
var d=document.documentElement.dataset,p=location.pathname,m=false;
function f(n,w,k){d[n]=innerWidth<w?"folded":"open";var v=k&&innerWidth>=768&&localStorage.getItem(k);if(v==="folded"||v==="open")d[n]=v}
if(p==="/basket")f("basketMap",1024,${js(BASKET_MAP_KEY)});
if(p==="/explore")f("exploreMap",768,${js(EXPLORE_MAP_KEY)});
if(/^\\/contents\\/[^/]+$/.test(p))f("placeMap",768);
if(p!=="/login"&&sessionStorage.getItem(${js(LOGIN_PENDING_KEY)})){m=true;if(p!=="/")sessionStorage.removeItem(${js(LOGIN_PENDING_KEY)})}
if(localStorage.getItem(${js(MEMBER_HINT_KEY)}))m=true;
if(innerWidth<1280||localStorage.getItem(${js(SIDEBAR_KEY)})==="collapsed")d.sidebar="collapsed";
if(m){d.member="";if(p==="/")location.replace(${js(MEMBER_HOME)})}
var t=JSON.parse(sessionStorage.getItem(${js(TALK_CURRENT_KEY)}));
if(t&&t.owner===localStorage.getItem(${js(MEMBER_HINT_KEY)}))d.talk=""
}catch(e){}})()`;
