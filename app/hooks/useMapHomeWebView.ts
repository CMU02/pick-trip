import { type ComponentRef, useEffect, useRef, useState } from 'react';
import type { WebView, WebViewProps } from 'react-native-webview';
import { KAKAO_MAP_JS_KEY } from '../constants/kakao';
import {
  buildKakaoMapHomeHtml,
  CLEAR_ANSWER_SCRIPT,
  dimPlacesScript,
  focusPlaceScript,
  holdViewScript,
  type MapFitPadding,
  type MapHomeMessage,
  type MapHomePlace,
  parseMapHomeMessage,
  selectAnswerScript,
  setPaddingScript,
  setPlacesScript,
  showAnswerScript,
} from '../utils/kakaoMapHomeHtml';
import { answerPins, type MapAnswer } from '../utils/mapAnswer';
import type { MapBounds } from '../utils/mapHome';
import { recoversAlone } from '../utils/mapHomeState';

// 화면이 바뀐 뒤 아래쪽 높이를 다시 재고 여백을 보낼 때까지. 그 전에 핀을 맞추면 새 카드에 가린다.
const LAYOUT_SETTLE_MS = 120;

interface MapHomeWebViewInput {
  regionId: string;
  // 지금 지역의 장소. 불러오는 중에는 비운다.
  places: MapHomePlace[];
  padding: MapFitPadding;
  // 번호 핀으로 띄울 추천
  answer: MapAnswer | null;
  // 고른 번호 핀
  selectedId: string | null;
  // 추천이 아닌 고른 곳
  focus: MapHomePlace | null;
  // 답을 기다리는 동안 장소를 점으로 물린다.
  dimmed: boolean;
  // 새 답에 맞춰 지도를 옮겨도 되는지. 간단 정보를 보는 동안과 held인 동안에는 false.
  canFit: boolean;
  // 지도가 대화에 덮였거나 질문을 쓰는 동안. 뒤에서 지도가 움직이지 않게 맞춤과 고른 핀을 풀린 뒤로 미룬다.
  held: boolean;
}

// 고른 핀이 바뀌면 화면의 높이가 정해진 뒤에 한 번만 보낸다. 핀이 새 카드에 가리면 지도가 그때 옮겨진다.
function useSettledPin(id: string | null, load: number, held: boolean, send: () => void) {
  const sent = useRef<{ load: number; id: string | null }>({ load: 0, id: null });
  const sendRef = useRef(send);
  useEffect(() => {
    sendRef.current = send;
  });
  useEffect(() => {
    if (!load || held) return;
    if ((sent.current.load === load ? sent.current.id : null) === id) return;
    const timer = setTimeout(() => {
      sent.current = { load, id };
      sendRef.current();
    }, LAYOUT_SETTLE_MS);
    return () => clearTimeout(timer);
  }, [id, load, held]);
}

// 지도 홈 WebView. HTML은 한 번만 만들고, 그 뒤로 바뀌는 것은 모두 스크립트로 보낸다.
// 지도가 새로 뜨면(다시 불러오기) 지금 상태를 처음부터 다시 보낸다.
export function useMapHomeWebView({
  regionId,
  places,
  padding,
  answer,
  selectedId,
  focus,
  dimmed,
  canFit,
  held,
}: MapHomeWebViewInput) {
  const webViewRef = useRef<ComponentRef<typeof WebView>>(null);
  const placesKey = `${regionId}:${places.map((place) => place.id).join(',')}`;
  // 이미 받아 둔 장소가 있으면 처음부터 올려 지도가 엉뚱한 곳을 비췄다 옮겨 가지 않게 한다.
  const [initial] = useState(() => ({
    source: KAKAO_MAP_JS_KEY
      ? {
          html: buildKakaoMapHomeHtml({
            appKey: KAKAO_MAP_JS_KEY,
            places,
            fitPadding: padding,
          }),
        }
      : null,
    drawn: { key: placesKey, regionId, count: places.length },
  }));
  const [webViewKey, setWebViewKey] = useState(0);
  const currentKey = useRef(0);
  const recoveredAt = useRef<number | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [loads, setLoads] = useState(0);
  const [bounds, setBounds] = useState<MapBounds | null>(null);
  // 지도가 뜰 때마다 오르는 번호. 0이면 아직 스크립트를 받을 준비가 안 됐다.
  const load = status === 'ready' ? loads : 0;

  const inject = (script: string) => webViewRef.current?.injectJavaScript(script);

  // 새 장소의 범위를 알려 줄 때까지 앞 장소의 범위로 세지 않는다.
  // biome-ignore lint/correctness/useExhaustiveDependencies: 장소 목록이 바뀔 때만 범위를 비운다
  useEffect(() => {
    setBounds(null);
  }, [placesKey]);

  // 장소를 보내기 전에 막고, 풀 때는 바뀐 여백을 받은 뒤에 푼다.
  // biome-ignore lint/correctness/useExhaustiveDependencies: inject는 ref만 읽는다
  useEffect(() => {
    if (!load) return;
    if (held) {
      inject(holdViewScript(true));
      return;
    }
    const timer = setTimeout(() => inject(holdViewScript(false)), LAYOUT_SETTLE_MS);
    return () => clearTimeout(timer);
  }, [held, load]);

  const drawnRef = useRef({ load: 0, ...initial.drawn });
  // biome-ignore lint/correctness/useExhaustiveDependencies: places는 매 렌더 새 배열이라 id 목록이 바뀔 때만 보낸다
  useEffect(() => {
    if (!load) return;
    const drawn = drawnRef.current.load === load ? drawnRef.current : initial.drawn;
    drawnRef.current = { load, key: placesKey, regionId, count: places.length };
    if (drawn.key === placesKey) return;
    // 같은 지역의 목록만 새로 받았으면 보던 자리를 지킨다.
    const fit = drawn.regionId !== regionId || drawn.count === 0;
    inject(setPlacesScript(places, { fit }));
  }, [placesKey, load]);

  const { top, minTop, bottom } = padding;
  // biome-ignore lint/correctness/useExhaustiveDependencies: inject는 ref만 읽는다
  useEffect(() => {
    if (load) inject(setPaddingScript({ top, minTop, bottom }));
  }, [top, minTop, bottom, load]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: inject는 ref만 읽는다
  useEffect(() => {
    if (load) inject(dimPlacesScript(dimmed));
  }, [dimmed, load]);

  // 핀은 높이를 다시 잰 뒤에 보내므로 그때의 최신 값을 읽는다.
  const latest = useRef({ padding, selectedId });
  useEffect(() => {
    latest.current = { padding, selectedId };
  });

  const reply = answer?.reply ?? null;
  const shownRef = useRef<{ load: number; reply: typeof reply; fitted: boolean }>({
    load: 0,
    reply: null,
    fitted: true,
  });
  // biome-ignore lint/correctness/useExhaustiveDependencies: 새 답이 왔거나 지도가 새로 떴거나 미뤄 둔 맞춤을 할 때만 보낸다. 여백이나 고른 핀이 바뀔 때마다 맞추면 사용자가 옮긴 지도가 되돌아간다
  useEffect(() => {
    if (!load) return;
    const shown = shownRef.current;
    const sameReply = (shown.load === load ? shown.reply : null) === reply;
    if (sameReply && (!reply || shown.fitted || !canFit)) return;
    const timer = setTimeout(() => {
      shownRef.current = { load, reply, fitted: canFit };
      if (!reply) {
        inject(CLEAR_ANSWER_SCRIPT);
        return;
      }
      inject(showAnswerScript(answerPins(answer), latest.current.padding, { keepView: !canFit }));
      // 핀을 새로 그리면 고른 핀이 풀린다.
      const { selectedId: id } = latest.current;
      if (id) inject(selectAnswerScript(id, { pan: false }));
    }, LAYOUT_SETTLE_MS);
    return () => clearTimeout(timer);
  }, [reply, load, canFit]);

  useSettledPin(selectedId, load, held, () => inject(selectAnswerScript(selectedId)));
  useSettledPin(focus?.id ?? null, load, held, () => inject(focusPlaceScript(focus)));

  const fail = () => {
    setStatus('failed');
    setBounds(null);
  };
  // 지도를 새로 띄운다.
  const reload = () => {
    currentKey.current += 1;
    setWebViewKey(currentKey.current);
    setStatus('loading');
    setBounds(null);
  };
  const processGone = () => {
    // iOS는 새로 띄우며 떼어 낸 WebView도 종료됐다고 알릴 수 있다.
    if (webViewKey !== currentKey.current) return;
    const now = Date.now();
    if (!recoversAlone(recoveredAt.current, now)) {
      fail();
      return;
    }
    recoveredAt.current = now;
    reload();
  };
  // 지도 HTML이 스스로 알리지 못하는 실패
  const failureProps = {
    onError: (event) => {
      // 라이브러리의 영어 오류 화면 대신 오류 카드를 쓴다.
      event.preventDefault();
      fail();
    },
    onRenderProcessGone: processGone,
    onContentProcessDidTerminate: processGone,
  } satisfies WebViewProps;

  return {
    webViewRef,
    webViewKey,
    failureProps,
    source: initial.source,
    status,
    bounds,
    reload,
    call: (method: 'zoomIn' | 'zoomOut' | 'fitAll') =>
      inject(`window.mapHome && window.mapHome.${method}();true;`),
    // 지도가 보낸 말. 지도 자체의 상태는 여기서 챙기고, 누른 것은 화면이 처리하게 돌려준다.
    receive: (
      data: string,
    ): Extract<MapHomeMessage, { type: 'select' | 'answer' | 'tap' }> | null => {
      const message = parseMapHomeMessage(data);
      switch (message?.type) {
        case undefined:
          return null;
        case 'ready':
          // 실패로 알린 뒤에도 늦게 준비될 수 있다.
          setStatus('ready');
          setLoads((count) => count + 1);
          return null;
        case 'error':
          fail();
          return null;
        case 'bounds': {
          const { south, west, north, east } = message;
          setBounds({ south, west, north, east });
          return null;
        }
        default:
          return message;
      }
    },
  };
}
