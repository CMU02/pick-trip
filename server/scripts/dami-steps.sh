#!/usr/bin/env bash
# 작은따옴표 안의 $는 jq 변수라 일부러 펼치지 않는다.
# shellcheck disable=SC2016
# 담이의 단계별 대화를 여러 번 보내 어긋난 답을 센다. 실제 서버(실제 Haiku)에 돌리는 측정용이며 CI가 아니다.
# 사용: server/scripts/dami-steps.sh [BASE_URL] [반복=10]
#   SCENARIO=full|no-region|date-first|question|keep|swap|move|partial|partial-add
#                                                      하나만 돌린다(기본은 전부). 하나면 1분 안팎이다.
#     keep     쉬는 곳이 든 바구니에 날짜를 말하고 "그대로 둘래"
#     swap     같은 시작에서 "비슷한 곳으로 바꿔 줘" 뒤 추천된 첫 곳으로 바꾼다
#     move     같은 시작에서 "날짜를 바꿀래" 뒤 그곳이 여는 날짜를 말한다
#     partial  하루만 쉬는 곳과 휴무를 확인할 수 없는 곳을 담고 날짜를 말한다. 두 곳의 안내가 있어야 한다
#     partial-add  날짜와 여는 곳 하나가 있을 때 하루만 쉬는 곳을 담는다. 그 답에 안내가 있어야 한다
#   SERVER_LOG=<서버 로그 파일>                        이번 실행에서 늘어난 줄의 toolCalls 최댓값을 잰다. 없으면 통과가 아니다.
# AI 키는 서버 환경변수로만 받는다. 이 스크립트는 키를 다루지 않는다.
# 종료 코드: 0 통과, 1 기준 초과, 2 통과 아님(확인하지 못한 것이 있음) 또는 실행 불가.
# 미성립: 재려는 상황에 닿지 않은 대화. 모델이 흔들릴 수 있어 시나리오마다 10번에 1번까지 둔다.
#
# 휴무 안내를 확인하는 법(밖에서 보는 것이라 일부만 확인한다)
#   쉬는 곳: 바구니 장소의 휴무일(GET /api/v1/contents/{id}의 restDate)이 "매주 ○요일"처럼 단순하고
#   여행 날짜가 모두 그 요일이면 갈 수 없는 곳으로 본다. 공휴일 예외, 계절, 축제처럼 복잡한 원문은 판단하지 않는다.
#   알림: 서버(DamiClosedNotice.told)처럼 담이의 한 문장에 장소 이름, 기간 문구("1월 11일과 12일 모두"),
#   쉰다는 말이 함께 있어야 한다. "부석사 박물관"은 "부석사"를 알린 것이 아니다.
#   이렇게 정한 곳이 이번 답이나 앞선 답에서 알려지지 않았으면 센다(step이 CLOSED 또는 PLAN일 때).
#   step=CLOSED인데 쉬는 곳을 정하지 못하면, 바구니 장소 가운데 하나라도 알려졌는지만 본다("부분 확인").
#   partial, partial-add는 날짜가 있고 step이 CLOSED가 아닌 답에서, 장소 이름과 쉰다는 말(하루만 쉬는 곳)이나
#   "쉬는 날을 확인"(확인 필요)이 한 문장에 없으면 휴무 미안내로 센다. 모델이 질문에 이름만 쓴 것은 안내가 아니다.
set -uo pipefail

command -v jq >/dev/null 2>&1 || { echo "jq가 필요합니다. 설치한 뒤 다시 실행하세요(macOS: brew install jq)." >&2; exit 2; }

BASE_URL="${1:-${BASE_URL:-http://localhost:8080}}"
REPEAT="${2:-10}"
SCENARIO="${SCENARIO:-}"
SERVER_LOG="${SERVER_LOG:-}"
ALL_SCENARIOS="full no-region date-first question keep swap move partial partial-add"
PARALLEL=4
TOOL_LIMIT=5

case "$REPEAT" in ''|*[!0-9]*|0) echo "반복은 1 이상의 정수입니다: $REPEAT" >&2; exit 2;; esac
if [[ -n "$SCENARIO" ]]; then
  case " $ALL_SCENARIOS " in
    *" $SCENARIO "*) ;;
    *) echo "모르는 시나리오: $SCENARIO (가능: $ALL_SCENARIOS)" >&2; exit 2;;
  esac
fi
if [[ -n "$SERVER_LOG" && ! -r "$SERVER_LOG" ]]; then
  echo "서버 로그를 읽을 수 없습니다: $SERVER_LOG" >&2; exit 2
fi

OUT="$(mktemp -d "${TMPDIR:-/tmp}/dami-steps.XXXXXX")" || exit 2
mkdir -p "$OUT/detail"
TODAY="$(date +%F)"
RUN="$(date +%s)-$RANDOM"
LOG_START=0
[[ -n "$SERVER_LOG" ]] && LOG_START="$(wc -l < "$SERVER_LOG" | tr -d ' ')"
echo "응답 원문: $OUT"

# ---- jq 함수 -------------------------------------------------------------
JQ_LIB='
# 단순한 매주 휴무만 요일 목록으로 읽는다. 예외나 계절이 섞였으면 null.
def closed_weekdays:
  (. // "") | gsub("<[^>]*>"; " ") | gsub("&nbsp;"; " ") | gsub("^\\s+|\\s+$"; "")
  | if test("휴일|정상|운영|영업|개관|제외|무휴|단[ ,]|[()~∼～\\-]|절기|계절|부터|[0-9] *월(?! *[0-9])") then null
    elif test("^[월화수목금토일]요일( *(휴무|휴관|휴장)일?)?$") then [.[0:1]]
    else [scan("매주 *[월화수목금토일]요일(?: *(?:,|·|및) *[월화수목금토일]요일)*") | scan("[월화수목금토일](?=요일)")]
      | if length == 0 then null else unique end
    end;
def epoch: strptime("%Y-%m-%d") | mktime;
def day($i): (epoch + $i * 86400) | gmtime;
def weekday($i): ["일","월","화","수","목","금","토"][day($i)[6]];
def md($i): day($i) as $t | "\($t[1] + 1)월 \($t[2])일";
# TripPeriod.phrase()와 같은 문구
def phrase($start; $n):
  ($start | md(0)) as $a
  | if $n == 0 then $a + "에"
    else ($start | day(0)[1]) as $m
      | ($start | if day($n)[1] == $m then "\(day($n)[2])일" else md($n) end) as $b
      | if $n == 1 then "\($a)과 \($b) 모두" else "\($a)부터 \($b)까지 모두" end
    end;
def regex_escape: gsub("(?<c>[\\\\^$.|?*+()\\[\\]{}])"; "\\\(.c)");
# DamiClosedNotice.CLOSED 와 같다. "쉬지 않아요", "안 쉬어요", "휴무가 아니에요"는 연다는 말이다.
def closed_word: "(?<!아)(?<!(?<!동)안 )(?<!(?<!동)안)(?:쉬(?![운워]|지[는도]? ?않|는 ?날[이은도]? ?(?:없|아[니닌닙]))|쉽(?=니)|쉰|쉴)|휴무(?!일?[이가은는도]? ?(?:없|아[니닌닙]))";
# DamiClosedNotice.NAME_END 와 같다.
def name_pattern($title; $ph):
  "(?<![\\p{L}\\p{N}])" + ($title | regex_escape)
  + "(?:(?:은|는|이|가|도|만|와|과|랑|이랑|하고|을|를|의|에|에는|에도|에서|에서는|나|이나|까지|부터|처럼)(?![\\p{L}\\p{N}])"
  + "|(?!\\s*[\\p{L}\\p{N}(])"
  + "|(?=\\s+(?:(?<!\\d)" + $ph + "|역시|모두|" + closed_word + ")))";
# 일부만 쉬거나(closed) 확인이 필요한(check) 곳을 한 문장에서 알렸는지
def noticed($text; $title; $kind):
  any($text | split("\n")[] | splits("(?<=[요다까])[.!?]\\s*");
    contains($title) and if $kind == "check" then test("쉬는 날을 확인") else test(closed_word) and (test("쉬는 날을 확인") | not) end);
def ro:
  (explode | last) as $c
  | if $c >= 44032 and $c <= 55203 and (($c - 44032) % 28) != 0 and (($c - 44032) % 28) != 8 then "으로" else "로" end;
'

# ---- 요청 ----------------------------------------------------------------
# 장소 상세를 한 번만 받아 둔다. 실패는 _failed로 남겨, 쉬지 않는 곳으로 묻히지 않고 통과를 막게 한다.
detail() {
  local file="$OUT/detail/$1.json" tmp
  if [[ ! -s "$file" && ! -e "$OUT/stop" ]]; then
    tmp="$(mktemp "$OUT/detail/tmp.XXXXXX")"
    curl -fsS --connect-timeout 5 -m 30 "$BASE_URL/api/v1/contents/$1" 2>/dev/null \
      | jq -ce 'select(type == "object" and has("contentId"))' >"$tmp" 2>/dev/null
    [[ -s "$tmp" ]] || echo '{"_failed":true}' >"$tmp"
    mv "$tmp" "$file"
  fi
  cat "$file" 2>/dev/null
}

# new_conv <시나리오> <번호> : DIR, DEVICE, TURN을 새로 잡는다
new_conv() {
  DIR="$OUT/$1-$2"; mkdir -p "$DIR"
  DEVICE="steps-$RUN-$1-$2"
  TURN=0
  MUST='[]'
  : >"$DIR/rows.tsv"
  jq -nc '{trip:{region:null,tripDate:null,companion:null,styles:[],travelModes:[],departTime:null,basket:[],companionNote:null},
           history:[],known:{}}' >"$DIR/state.json"
}

state() { jq -r "$JQ_LIB $1" "$DIR/state.json"; }
resp() { jq -r "$JQ_LIB $1" "$DIR/turn-$TURN.json"; }
set_state() { jq -c "$@" "$DIR/state.json" >"$DIR/state.new" && mv "$DIR/state.new" "$DIR/state.json"; }

# rows.tsv에 실패한 턴을 남긴다. <시간> <이유>
fail_row() {
  printf '1\t%s\t-\t0\t0\t0\t0\t0\t0\t0\n' "$1" >>"$DIR/rows.tsv"
  echo "  실패: ${DIR##*/} ${TURN}번째 턴 $2" >&2
}

# say <message> : 한 턴을 보내고 센 값을 rows.tsv에 남긴다. 실패하면 1.
# 열: 실패 시간 step 맞지않는부품 질문2+ 휴무미안내 step없음 부분확인 부품수 휴무판정
say() {
  # 중단한 뒤에는 유료 호출을 더 하지 않는다.
  [[ -e "$OUT/stop" ]] && return 1
  TURN=$((TURN + 1))
  local body="$DIR/turn-$TURN.json" meta code secs
  jq -c --arg m "$1" --arg d "$TODAY" \
    '{message:$m,history:.history[-20:],trip:.trip,today:$d,supportedCatalogIds:["pick-trip:dami-travel/1"]}' \
    "$DIR/state.json" >"$DIR/request-$TURN.json"
  meta="$(curl -sS --connect-timeout 5 -m 90 -o "$body" -w '%{http_code} %{time_total}' -X POST "$BASE_URL/api/v1/dami/messages" \
    -H 'Content-Type: application/json' -H "X-Device-Id: $DEVICE" --data-binary @- <"$DIR/request-$TURN.json" 2>"$DIR/curl-$TURN.err")"
  code="${meta%% *}"; secs="${meta##* }"
  if [[ "$code" != 200 ]] || ! jq -e '.text | type == "string"' "$body" >/dev/null 2>&1; then
    fail_row "${secs:-0}" "HTTP ${code:-000} ($body)"
    return 1
  fi

  # 앱처럼 action을 다음 요청의 trip에 적용하고 history를 잇는다.
  set_state --arg m "$1" --slurpfile r "$body" '
    $r[0] as $res
    | reduce ($res.places // [])[].content as $p (.; .known[$p.contentId] = {title:$p.title, region:$p.region})
    | reduce ($res.actions // [])[] as $a (.;
        if $a.type == "SET_REGION" then
          (if .trip.region != $a.region then .trip.basket = [] else . end) | .trip.region = $a.region | .trip.departTime = null
        elif $a.type == "SET_TRIP_DATE" then .trip.tripDate = {startDate:$a.startDate, nights:$a.nights} | .trip.departTime = null
        elif $a.type == "SET_COMPANION" then .trip.companion = $a.companion | .trip.companionNote = null
        elif $a.type == "SET_STYLES" then .trip.styles = $a.styles
        elif $a.type == "SET_TRAVEL_MODES" then .trip.travelModes = $a.travelModes
        elif $a.type == "SET_DEPART_TIME" then .trip.departTime = $a.departTime
        elif $a.type == "ADD_PLACES" then
          reduce ($a.contentIds // [])[] as $id (.;
            if any(.trip.basket[]; .contentId == $id) or (.trip.basket | length) >= 30 then .
            else .trip.basket += [{contentId:$id, title:(.known[$id].title // $id), priority:null, stayMinutes:null}] end)
        elif $a.type == "REMOVE_PLACE" then .trip.basket |= map(select(.contentId as $id | ($a.contentIds // []) | index($id) | not))
        elif $a.type == "SET_PRIORITY" or $a.type == "SET_STAY_MINUTES" then
          .trip.basket |= map(if .contentId as $id | ($a.contentIds // []) | index($id) then
            (if $a.type == "SET_PRIORITY" then .priority = $a.priority else .stayMinutes = $a.stayMinutes end) else . end)
        else . end)
    | if $res.companionNote then .trip.companionNote = $res.companionNote else . end
    | .history += [{user:$m, dami:(if ($res.text | startswith("쉬는 곳은 그대로 둘게요.")) then $res.text[0:1000] else $res.text[-1000:] end),
        places:[($res.places // [])[:12][].content | {contentId, title, region}]}]' \
    || { fail_row "$secs" "응답을 적용하지 못함 ($body)"; return 1; }
  cp "$DIR/state.json" "$DIR/state-$TURN.json"

  # PLACES의 셋째 칩이 앞의 두 칩과 같은 뜻인지 센다. 통과 기준은 아니다.
  jq -r 'select(.step == "PLACES" and .suggestions[0:2] == ["이걸로 정할게", "다른 곳도 볼래"]) | .suggestions[2] // empty
    | select(test("정할|정해|결정|이대로|이걸로|(다른|딴) *(곳|데|장소)|더 *(보|볼|알아|추천|찾|없)"))' "$body" >>"$DIR/chips.txt"

  local id rest='{}'
  if [[ "$(state '.trip.tripDate != null')" = true ]]; then
    for id in $(state '.trip.basket[].contentId'); do
      rest="$(detail "$id" | jq -c --argjson acc "$rest" --arg id "$id" "$JQ_LIB"'$acc + {($id): (.restDate | closed_weekdays)}')"
    done
  fi

  jq -r --arg secs "$secs" --argjson rest "$rest" --argjson must "$MUST" --slurpfile s "$DIR/state.json" "$JQ_LIB"'
    . as $res | $s[0] as $st | ($res.step // null) as $step
    | [ $res.a2ui[]?.createSurface.components[]?.component | select(. != "Stack") ] as $parts
    | {REGION:["PlaceCard"], CLOSED:["PlaceCard"], PLACES:["PlaceCard","PlaceCompare","AskDami"],
       DATE:["DatePicker"], PLAN:["PlanPreview","PrimaryButton"]} as $allowed
    | (if $step == null then 0 else [ $parts[] | select(. as $c | ($allowed[$step] // []) | index($c) | not) ] | length end) as $wrong
    | (if ([ $res.text | scan("[?？]") ] | length) >= 2 then 1 else 0 end) as $double
    | $st.trip.tripDate as $date
    | (if $date == null or ($step != "CLOSED" and $step != "PLAN") then {bad:0, partial:0, judged:0}
       else phrase($date.startDate; $date.nights) as $ph
         | def told($title):
             any($st.history[].dami | split("\n")[]
                 | (if endswith($ph + " 쉬어요. 비슷한 곳으로 바꿀까요, 날짜를 옮길까요?") then . else splits("(?<=[요다까])[.!?]\\s*") end);
               test(closed_word) and test("(?<!\\d)" + $ph) and test(name_pattern($title; $ph)));
           [ $st.trip.basket[]
             | select($rest[.contentId] as $w | $w != null
                 and all(range(0; $date.nights + 1); . as $i | ($date.startDate | weekday($i)) as $d | $w | index($d)))
             | .title ] as $closed
         | if ($closed | length) > 0 then {bad:(if all($closed[]; . as $t | told($t)) then 0 else 1 end), partial:0, judged:1}
           elif $step == "CLOSED" then {bad:(if any($st.trip.basket[].title; . as $t | told($t)) then 0 else 1 end), partial:1, judged:0}
           else {bad:0, partial:0, judged:0} end
       end) as $closure
    # MUST는 {title, kind} 목록이다. 담겨 있는 그곳의 안내가 한 문장에 있어야 한다.
    | (if ($must | length) > 0 and $step != "CLOSED" and $date != null
          and all($must[]; .title as $t | any($st.trip.basket[]; .title == $t))
       then $closure | .judged = 1
         | if all($must[]; . as $m | noticed($res.text; $m.title; $m.kind)) then . else .bad = 1 end
       else $closure end) as $closure
    | [0, $secs, ($step // "-"), $wrong, $double, $closure.bad, (if $step == null then 1 else 0 end), $closure.partial, ($parts | length),
       $closure.judged]
    | @tsv' "$body" >>"$DIR/rows.tsv" || {
    # 세지 못한 턴이 0으로 묻히지 않게 실패로 남긴다.
    fail_row "$secs" "응답을 세지 못함 ($body)"; return 1
  }
}

# 바구니와 지역을 직접 채운다. <장소 JSON 배열: {contentId,title,region}>
fill_basket() {
  set_state --argjson p "$1" '.trip.region = ($p[0].region // .trip.region)
    | .trip.basket = [$p[] | {contentId, title, priority:null, stayMinutes:null}]
    | reduce $p[] as $x (.; .known[$x.contentId] = {title:$x.title, region:$x.region})'
}

# ---- 시나리오 -------------------------------------------------------------
# 설계 문서의 대화 예시. 장소 이름은 응답에서 꺼낸다.
scn_full() {
  say "영주 1박 2일, 부모님과 함께 가요" || return
  say "다른 곳도 볼래" || return
  # 앱에서 ＋로 두 곳을 담은 것과 같다.
  local two name
  # 가장 최근에 보여 준 곳부터 겹치지 않게 두 곳
  two="$(state '[.history[] | .places] | reverse | add // []
    | reduce .[] as $p ([]; if any(.[]; .contentId == $p.contentId) then . else . + [$p] end) | .[:2]')"
  fill_basket "$two" || { fail_row 0 "바구니를 채우지 못함"; return 1; }
  say "담은 곳으로 정할게" || return
  say "1월 11일" || return
  name="$(jq -rn --slurpfile r "$DIR/turn-$TURN.json" --slurpfile s "$DIR/state.json" '
    [$s[0].trip.basket[].contentId] as $in
    | [$r[0].places[]?.content, ($s[0].history[].places[])] | map(select(.contentId as $id | $in | index($id) | not)) | .[0].title // empty')"
  if [[ -n "$name" ]]; then
    say "$name$(jq -rn --arg n "$name" "$JQ_LIB"'$n | ro') 바꿔 줘" || return
  else
    echo "바꿀 장소가 없어 마지막 턴을 보내지 못함" >"$DIR/unmet"
  fi
}

scn_no_region() {
  say "경상도 쪽 추천해 줘" || return
  say "영주로 볼래"
}

scn_date_first() {
  say "1월 11일에 영주 1박 2일" || return
  say "이걸로 정할게"
}

scn_question() {
  fill_basket "$TWO_PLACES" || { fail_row 0 "바구니를 채우지 못함"; return 1; }
  say "주차 돼?" || return
  # 출발일을 묻는 답의 수. 참고 수치이며 기준이 아니다.
  jq -r 'select(.step == "PLACES")
    | select(.text | test("(언제|며칠|어느 *날|날짜|출발일)[^.!?？]*[?？]|(출발일|날짜)[^.!?？]*(알려|말해|골라|정해) *(줘|주)")) | .text' \
    "$DIR/turn-$TURN.json" >>"$DIR/ask.txt"
}

# 쉬는 곳이 든 바구니에 날짜를 말한다. CLOSED에 닿지 않으면 1. 그러면 재려는 상황이 아니므로 더 보내지 않는다.
start_closed() {
  fill_basket "$KEEP_PLACES" || { fail_row 0 "바구니를 채우지 못함"; return 1; }
  say "${KEEP_DAY}에 당일치기로 갈게" || return 1
  [[ "$(state '.trip.tripDate | "\(.startDate) \(.nights)"')" = "$KEEP_DATE 0" && "$(resp '.step')" = CLOSED ]]
}

scn_keep() {
  start_closed || return 0
  say "그대로 둘래" || return
  say "10시에 출발할래"
}

scn_swap() {
  start_closed || return 0
  say "비슷한 곳으로 바꿔 줘" || return
  local name
  name="$(jq -r --slurpfile s "$DIR/state.json" '[$s[0].trip.basket[].contentId] as $in
    | [.places[]?.content | select(.contentId as $id | $in | index($id) | not)] | .[0].title // empty' "$DIR/turn-$TURN.json")"
  [[ -n "$name" ]] || return 0
  say "$name$(jq -rn --arg n "$name" "$JQ_LIB"'$n | ro') 바꿔 줘"
}

scn_move() {
  start_closed || return 0
  say "날짜를 바꿀래" || return
  [[ "$(resp '.step')" = DATE ]] || return 0
  say "${MOVE_DAY}에 당일치기로 갈게"
}

scn_partial() {
  fill_basket "$PARTIAL_PLACES" || { fail_row 0 "바구니를 채우지 못함"; return 1; }
  MUST="$(jq -c '[{title:.[0].title, kind:"closed"}, {title:.[1].title, kind:"check"}]' <<<"$PARTIAL_PLACES")"
  say "${PARTIAL_DAY}에 1박 2일로 갈게"
}

scn_partial_add() {
  local open added title
  open="$(jq -c '[.[1]]' <<<"$ADD_PLACES")"
  added="$(jq -c '.[0]' <<<"$ADD_PLACES")"
  title="$(jq -r .title <<<"$added")"
  fill_basket "$open" || { fail_row 0 "바구니를 채우지 못함"; return 1; }
  # 담이가 앞에서 추천한 곳을 담아 달라고 하는 것과 같다.
  set_state --arg d "$ADD_DATE" --argjson a "$added" '.trip.tripDate = {startDate:$d, nights:1}
    | .known[$a.contentId] = {title:$a.title, region:$a.region}
    | .history += [{user:"가 볼 만한 곳 알려 줘", dami:"이런 곳이 있어요.", places:[$a]}]' \
    || { fail_row 0 "날짜를 채우지 못함"; return 1; }
  MUST="$(jq -nc --arg t "$title" '[{title:$t, kind:"closed"}]')"
  say "$title 담아 줘" || return
  MUST='[]'
  jq -e --arg t "$title" 'any(.trip.basket[]; .title == $t)' "$DIR/state.json" >/dev/null || return 0
  say "10시에 출발할래" || return
  # 같은 안내가 되풀이된 답의 수. 참고 수치이며 기준이 아니다.
  jq -r --arg t "$title" "$JQ_LIB"'select(noticed(.text; $t; "closed")) | "1"' "$DIR/turn-$TURN.json" >>"$DIR/repeat.txt"
}

# 재려는 상황에 닿았는지 본다. 닿지 않았으면 이유를 한 줄로 낸다. <시나리오>
unmet_reason() {
  local turns='[]' states='[]' i=1 judged
  while [[ -s "$DIR/state-$i.json" ]]; do
    turns="$(jq -c --argjson a "$turns" \
      '$a + [{step, parts:[.a2ui[]?.createSurface.components[]?.component]}]' "$DIR/turn-$i.json")"
    states="$(jq -c --argjson a "$states" '$a + [.trip]' "$DIR/state-$i.json")"
    i=$((i + 1))
  done
  judged="$(awk -F'\t' '{n += $10} END {print n + 0}' "$DIR/rows.tsv")"
  jq -rn --arg s "$1" --argjson t "$turns" --argjson st "$states" --arg d "$D0111" --arg k "$KEEP_DATE" --argjson judged "$judged" \
    --arg mv "$MOVE_DATE" --arg pd "$PARTIAL_DATE" --arg ad "$ADD_DATE" --argjson kp "${KEEP_PLACES:-[]}" \
    --argjson ap "${ADD_PLACES:-[]}" '
    def step($i): $t[$i].step // "없음";
    def date($i): $st[$i].tripDate | if . == null then "없음" else "\(.startDate) \(.nights)박" end;
    def basket($i): $st[$i].basket // [] | length;
    def ids($i): [$st[$i].basket[]?.contentId];
    def need(ok; why): if ok then empty else why end;
    # 셋 다 첫 턴은 keep과 같다.
    def closed_start:
      need(step(0) == "CLOSED"; "첫 턴이 CLOSED가 아님(\(step(0)))"),
      need(date(0) == "\($k) 0박"; "첫 답에서 당일치기 날짜가 반영되지 않음(\(date(0)))");
    [ if $s == "full" then
        need(basket(2) >= 2; "담긴 곳이 \(basket(2))곳"),
        need(step(2) == "DATE"; "셋째 턴이 DATE가 아님(\(step(2)))"),
        need(date(3) == "\($d) 1박"; "날짜가 반영되지 않음(\(date(3)))")
      elif $s == "date-first" then
        need(date(0) == "\($d) 1박"; "첫 답에서 날짜가 반영되지 않음(\(date(0)))"),
        need($st[0].region == "YEONGJU"; "첫 답에서 지역이 반영되지 않음"),
        need(basket(1) >= 2; "둘째 답 뒤 바구니가 \(basket(1))곳"),
        need(step(1) == "PLAN" or step(1) == "CLOSED"; "둘째 턴이 PLAN·CLOSED가 아님(\(step(1)))")
      elif $s == "keep" then
        closed_start,
        if ($t | length) > 1 then need(step(1) != "CLOSED"; "그대로 둘래 뒤에도 CLOSED") else empty end,
        need($judged > 0; "쉬는 곳을 판정한 턴이 없음")
      elif $s == "swap" then
        closed_start,
        if step(0) != "CLOSED" then empty
        else (($st | length) - 1) as $last
          | $kp[0].contentId as $gone
          | need(($t | length) > 2 or (ids($last) | index($gone) | not); "바꿀 추천 장소가 없음"),
            if ($t | length) > 2 or (ids($last) | index($gone) | not) then
              need(ids($last) | index($gone) | not; "쉬는 곳이 바구니에 남음"),
              need((ids($last) - [$kp[].contentId]) | length > 0; "새 곳이 담기지 않음"),
              need(step($last) != "CLOSED"; "바꾼 뒤에도 CLOSED")
            else empty end
        end
      elif $s == "move" then
        closed_start,
        if step(0) != "CLOSED" then empty
        else
          need(step(1) == "DATE"; "날짜를 바꿀래 뒤가 DATE가 아님(\(step(1)))"),
          need($t[1].parts // [] | index("DatePicker"); "날짜를 바꿀래 뒤에 달력이 없음"),
          if ($t | length) > 2 then
            need(date(2) == "\($mv) 0박"; "새 날짜가 저장되지 않음(\(date(2)))"),
            need(step(2) != "CLOSED"; "여는 날짜를 말한 뒤에도 CLOSED")
          else empty end
        end
      elif $s == "partial" then
        need(date(0) == "\($pd) 1박"; "날짜가 반영되지 않음(\(date(0)))"),
        need(step(0) == "PLAN"; "PLAN이 아님(\(step(0)))")
      elif $s == "partial-add" then
        need(ids(0) | index($ap[0].contentId); "말한 곳이 담기지 않음"),
        need(date(0) == "\($ad) 1박"; "날짜가 바뀜(\(date(0)))"),
        need(step(0) != "CLOSED"; "첫 턴이 CLOSED")
      elif $s == "no-region" then
        need(step(0) == "REGION"; "첫 턴이 REGION이 아님(\(step(0)))"),
        need(step(1) == "PLACES"; "둘째 턴이 PLACES가 아님(\(step(1)))"),
        need($st[1].region == "YEONGJU"; "지역이 반영되지 않음")
      else empty end ] | join(", ")'
}

run_conv() {
  new_conv "$1" "$2"
  "scn_${1//-/_}"
  [[ -e "$OUT/stop" ]] && return
  # 실패한 대화는 요청 실패로 이미 센다.
  if ! grep -q '^1' "$DIR/rows.tsv" && [[ ! -s "$DIR/unmet" ]]; then
    local why
    why="$(unmet_reason "$1")" || why="상황을 확인하지 못함"
    [[ -z "$why" ]] || echo "$why" >"$DIR/unmet"
  fi
  [[ ! -s "$DIR/unmet" ]] || echo "  미성립 ${DIR##*/}: $(cat "$DIR/unmet")" >&2
  : >"$DIR/done"
}

# Ctrl-C로 멈추면 뒤에서 도는 대화와 curl까지 끝낸다. 백그라운드 작업은 SIGINT를 무시해 직접 끝내야 한다.
kill_tree() {
  local child
  for child in $(pgrep -P "$1"); do kill_tree "$child"; done
  kill "$1" 2>/dev/null
}
stop_all() {
  trap '' INT TERM
  : >"$OUT/stop"
  local pid
  for pid in $(jobs -rp); do kill_tree "$pid"; done
  wait
  echo "중단했습니다. 응답 원문: $OUT" >&2
  exit 130
}
trap stop_all INT TERM

# ---- 준비: 바구니에 넣을 장소를 공개 콘텐츠 API에서 찾는다 ---------------------------
list_places() { # <지역> <contentTypeId>
  curl -fsS --connect-timeout 5 -m 30 "$BASE_URL/api/v1/contents?region=$1&contentTypeId=$2&size=40" 2>/dev/null \
    | jq -c '.items[]? | {contentId, title, region}' 2>/dev/null
}

# 담이는 DB에 있는 장소의 휴무만 계산하므로 DB에 있는지 확인한다.
in_db() {
  curl -fsS --connect-timeout 5 -m 30 -X POST "$BASE_URL/api/v1/contents/summaries" -H 'Content-Type: application/json' \
    --data-binary "$(jq -nc --arg id "$1" '{contentIds:[$id]}')" 2>/dev/null | jq -e '.items | length == 1' >/dev/null 2>&1
}

TWO_PLACES=''
find_two_places() {
  TWO_PLACES="$( { list_places YEONGJU 12; list_places YEONGJU 14; } | while IFS= read -r p; do
    in_db "$(jq -r .contentId <<<"$p")" && echo "$p"
  done | head -2 | jq -sc 'select(length == 2)' )"
}

KEEP_PLACES=''; KEEP_DATE=''; KEEP_DAY=''; MOVE_DATE=''; MOVE_DAY=''
# TourAPI 한도를 아끼려고 상세는 40곳까지만 본다.
find_keep_places() {
  [[ -z "$KEEP_PLACES" ]] || return 0
  local closed='' other='' checked=0 p id days
  { list_places YEONGJU 14; list_places HADONG 14; list_places YECHEON 14; } >"$OUT/candidates.jsonl"
  while IFS= read -r p; do
    [[ $checked -ge 40 ]] && break
    checked=$((checked + 1))
    id="$(jq -r .contentId <<<"$p")"
    days="$(detail "$id" | jq -c "$JQ_LIB"'.restDate | closed_weekdays')"
    [[ "$days" != null ]] || continue
    in_db "$id" || continue
    closed="$p"
    # 일주일 뒤부터 찾은 첫 쉬는 요일
    KEEP_DATE="$(jq -rn --arg t "$TODAY" --argjson w "$days" "$JQ_LIB"'
      first(range(7; 14) as $i | select(($t | weekday($i)) as $d | $w | index($d)) | $t | day($i) | strftime("%Y-%m-%d"))')"
    break
  done <"$OUT/candidates.jsonl"
  [[ -n "$closed" ]] || return
  # 두 번째 곳은 쉬는 곳과 같은 지역에서 고른다.
  while IFS= read -r p; do
    id="$(jq -r .contentId <<<"$p")"
    [[ "$id" != "$(jq -r .contentId <<<"$closed")" ]] || continue
    in_db "$id" || continue
    other="$p"; break
  done < <(list_places "$(jq -r .region <<<"$closed")" 12)
  [[ -n "$other" ]] || return
  KEEP_PLACES="$(jq -sc . <<<"$closed $other")"
  KEEP_DAY="$(jq -rn --arg d "$KEEP_DATE" "$JQ_LIB"'$d | md(0)')"
  # move가 옮길 날: 쉬는 날 다음부터 두 곳 모두 쉬는 요일이 아닌 첫날
  days="$( { detail "$(jq -r .contentId <<<"$closed")"; detail "$(jq -r .contentId <<<"$other")"; } \
    | jq -sc "$JQ_LIB"'[.[] | .restDate | closed_weekdays // []] | add')"
  MOVE_DATE="$(jq -rn --arg d "$KEEP_DATE" --argjson w "$days" "$JQ_LIB"'
    first(range(1; 8) as $i | select(($d | weekday($i)) as $x | $w | index($x) | not) | $d | day($i) | strftime("%Y-%m-%d")) // empty')"
  [[ -z "$MOVE_DATE" ]] || MOVE_DAY="$(jq -rn --arg d "$MOVE_DATE" "$JQ_LIB"'$d | md(0)')"
}

PARTIAL_PLACES=''; PARTIAL_DATE=''; PARTIAL_DAY=''; ADD_PLACES=''; ADD_DATE=''
# 같은 지역에서 '하루만 쉬는 곳'과 짝이 될 곳을 찾아 {places:[쉬는 곳, 짝], date}를 낸다. <empty|open>
# 서버가 확실히 그렇게 보는 곳만 고른다. 쉬는 곳은 원문이 '매주 ○요일' 하나뿐인 곳, empty(확인 필요)는 휴무일이
# 비었고 이용 시간도 늘 연다고 읽히지 않는 곳, open은 '연중무휴'인 곳이다. 축제는 뺀다. 상세는 40곳까지만 본다.
find_pair() {
  local region p id kind weekly second checked=0 w=''
  for region in YEONGJU HADONG YECHEON; do
    weekly=''; second=''
    while IFS= read -r p; do
      [[ $checked -ge 40 ]] && break
      checked=$((checked + 1))
      id="$(jq -r .contentId <<<"$p")"
      kind="$(detail "$id" | jq -r '
        def plain: (. // "") | gsub("<[^>]*>|&nbsp;"; " ") | gsub("^\\s+|\\s+$"; "");
        if (has("contentId") | not) or .category == "FESTIVAL" then empty
        elif (.restDate | plain | test("^(매주 *)?[월화수목금토일]요일( *(휴무|휴관|휴장)일?)?$")) then
          .restDate | plain | [scan("[월화수목금토일](?=요일)")][0]
        elif (.restDate | plain | test("^연중 *무휴$")) then "open"
        elif (.restDate | plain) == "" and (.useTime | plain | test("상시|24 *시간|연중|개방|제한") | not) then "empty"
        else empty end')"
      case "$kind" in
        '') continue ;;
        empty|open) [[ "$kind" = "$1" && -z "$second" ]] && in_db "$id" && second="$p" ;;
        *) [[ -z "$weekly" ]] && in_db "$id" && { weekly="$p"; w="$kind"; } ;;
      esac
      [[ -n "$weekly" && -n "$second" ]] && break
    done < <(list_places "$region" 14; list_places "$region" 12)
    [[ -n "$weekly" && -n "$second" ]] && break
  done
  [[ -n "$weekly" && -n "$second" ]] || return
  # 첫날이 쉬는 요일이고 둘째 날은 아닌 1박 2일
  jq -sc --arg d "$(jq -rn --arg t "$TODAY" --arg w "$w" "$JQ_LIB"'
      first(range(7; 14) as $i | select(($t | weekday($i)) == $w) | $t | day($i) | strftime("%Y-%m-%d"))')" \
    '{places:., date:$d}' <<<"$weekly $second"
}

# ---- 실행 ----------------------------------------------------------------
# 서버는 지난 날짜를 버리므로 "1월 11일"은 오늘 이후의 첫 1월 11일이다.
D0111="${TODAY%%-*}-01-11"
[[ "$D0111" < "$TODAY" ]] && D0111="$((${TODAY%%-*} + 1))-01-11"
SKIPPED=''
RAN=''
for s in ${SCENARIO:-$ALL_SCENARIOS}; do
  if [[ "$s" = question ]]; then
    find_two_places
    [[ -n "$TWO_PLACES" ]] || { echo "question 건너뜀: 담을 두 곳을 찾지 못했습니다." >&2; SKIPPED="$SKIPPED $s"; continue; }
  fi
  if [[ "$s" = keep || "$s" = swap || "$s" = move ]]; then
    find_keep_places
    [[ -n "$KEEP_PLACES" ]] || { echo "$s 건너뜀: 여행 내내 쉬는 곳을 만들 장소를 찾지 못했습니다." >&2; SKIPPED="$SKIPPED $s"; continue; }
    [[ "$s" != move || -n "$MOVE_DATE" ]] || { echo "move 건너뜀: 옮길 여는 날짜를 찾지 못했습니다." >&2; SKIPPED="$SKIPPED $s"; continue; }
    echo "$s: $(jq -r '.[0].title' <<<"$KEEP_PLACES")이(가) 쉬는 $KEEP_DATE"
  fi
  if [[ "$s" = partial ]]; then
    pair="$(find_pair empty)"
    [[ -n "$pair" ]] || { echo "partial 건너뜀: 하루만 쉬는 곳과 휴무를 확인할 수 없는 곳을 찾지 못했습니다." >&2; SKIPPED="$SKIPPED $s"; continue; }
    PARTIAL_PLACES="$(jq -c .places <<<"$pair")"; PARTIAL_DATE="$(jq -r .date <<<"$pair")"
    PARTIAL_DAY="$(jq -rn --arg d "$PARTIAL_DATE" "$JQ_LIB"'$d | md(0)')"
    echo "partial: $(jq -r 'map(.title) | join(", ")' <<<"$PARTIAL_PLACES"), ${PARTIAL_DATE}부터 1박"
  fi
  if [[ "$s" = partial-add ]]; then
    pair="$(find_pair open)"
    [[ -n "$pair" ]] || { echo "partial-add 건너뜀: 하루만 쉬는 곳과 여는 곳을 찾지 못했습니다." >&2; SKIPPED="$SKIPPED $s"; continue; }
    ADD_PLACES="$(jq -c .places <<<"$pair")"; ADD_DATE="$(jq -r .date <<<"$pair")"
    echo "partial-add: $(jq -r '"\(.[1].title)에 \(.[0].title) 담기"' <<<"$ADD_PLACES"), ${ADD_DATE}부터 1박"
  fi
  RAN="$RAN $s"
  i=1
  while [[ $i -le $REPEAT ]]; do
    while [[ "$(jobs -rp | wc -l)" -ge $PARALLEL ]]; do sleep 0.2; done
    run_conv "$s" "$i" &
    i=$((i + 1))
  done
  # 시나리오를 섞지 않아야 시간이 시나리오별로 비교된다.
  wait
done

# ---- 집계 ----------------------------------------------------------------
# stats <rows 파일> : 턴 실패 부품 질문 휴무 step없음 부분확인 부품수 휴무판정 중앙값 p90 최대
stats() {
  jq -Rrs '
    [split("\n")[] | select(length > 0) | split("\t")] as $r
    | def sum($i): [$r[] | .[$i] | tonumber] | add // 0;
      def r2: . * 100 | round / 100;
      ([$r[] | select(.[0] == "0") | .[1] | tonumber] | sort) as $t
    | ($t | length) as $n
    | [($r | length), sum(0), sum(3), sum(4), sum(5), sum(6), sum(7), sum(8), sum(9),
       (if $n == 0 then "-" else (($t[(($n - 1) / 2 | floor)] + $t[($n / 2 | floor)]) / 2 | r2) end),
       (if $n == 0 then "-" else ($t[($n * 0.9 | ceil) - 1] | r2) end),
       (if $n == 0 then "-" else ($t[-1] | r2) end)]
    | @tsv' "$1"
}

FAIL=0
REASONS=''
reason() { REASONS="$REASONS
- $1"; FAIL=1; }
# 질문이 둘 이상인 답과 미성립은 대화 10번에 1번까지
DOUBLE_ALLOWED=$((REPEAT / 10))
UNMET_ALLOWED=$((REPEAT / 10))
: >"$OUT/all.tsv"

echo
echo "| 시나리오 | 대화 | 턴 | 맞지 않는 부품 | 질문 둘 이상 | 휴무 미안내 | 휴무 판정 턴 | 요청 실패 | step 없음 | 미성립 | 중앙값(초) | p90 | 최대 | 결과 |"
echo "|---|---|---|---|---|---|---|---|---|---|---|---|---|---|"
for s in $RAN; do
  : >"$OUT/$s.tsv"
  unmet=0; lost=0; i=1
  while [[ $i -le $REPEAT ]]; do
    d="$OUT/$s-$i"
    cat "$d/rows.tsv" >>"$OUT/$s.tsv"
    [[ -s "$d/unmet" ]] && unmet=$((unmet + 1))
    [[ -e "$d/done" ]] || lost=$((lost + 1))
    i=$((i + 1))
  done
  cat "$OUT/$s.tsv" >>"$OUT/all.tsv"
  IFS=$'\t' read -r turns failed wrong double closure nostep partial parts judged median p90 max <<<"$(stats "$OUT/$s.tsv")"
  failed=$((failed + lost))
  verdict="통과"
  if [[ $wrong -gt 0 || $double -gt $DOUBLE_ALLOWED || $closure -gt 0 || $failed -gt 0 || $nostep -gt 0 || $unmet -gt $UNMET_ALLOWED ]]; then
    verdict="실패"
    reason "$s 시나리오가 기준을 넘음"
  fi
  echo "| $s | $REPEAT | $turns | $wrong | $double | $closure | $judged | $failed | $nostep | $unmet | $median | $p90 | $max | $verdict |"
done
for s in $SKIPPED; do
  echo "| $s | 0 | 0 | - | - | - | - | - | - | - | - | - | - | 건너뜀 |"
done

echo
echo "단계 흐름(대화 수와 step 순서, -는 실패하거나 step이 없는 턴):"
for s in $RAN; do
  i=1
  while [[ $i -le $REPEAT ]]; do
    echo "$s: $(cut -f3 "$OUT/$s-$i/rows.tsv" | tr '\n' ' ')"
    i=$((i + 1))
  done
done | sort | uniq -c

if [[ -n "$RAN" ]]; then
  IFS=$'\t' read -r turns failed wrong double closure nostep partial parts judged median p90 max <<<"$(stats "$OUT/all.tsv")"
  echo
  echo "전체 ${turns}턴: 중앙값 ${median}초, p90 ${p90}초, 최대 ${max}초(참고, 기준 아님)"
  echo "속도는 모델 상태에 따라 달라지므로 이전 서버에 같은 요청($OUT/*/request-*.json)을 같은 때에 보내 비교하세요."
  echo "기준: 맞지 않는 부품 0, 휴무 미안내 0, 질문 둘 이상 시나리오마다 ${DOUBLE_ALLOWED} 이하, 미성립 시나리오마다 ${UNMET_ALLOWED} 이하, 요청 실패 0"
  # question의 답은 부품이 없어도 되므로, 부품이 와야 하는 시나리오만 센다.
  expected=0; expected_parts=0
  for s in $RAN; do
    [[ "$s" = question ]] && continue
    expected=1
    expected_parts=$((expected_parts + $(stats "$OUT/$s.tsv" | cut -f8)))
  done
  [[ $expected -eq 1 && $expected_parts -eq 0 ]] && reason "부품이 하나도 오지 않아 부품 검사를 하지 못함(서버의 담이 UI 설정 확인)"
  [[ $parts -eq 0 ]] && echo "부품 검사: 하지 못함(받은 부품이 없음)"
  [[ $partial -gt 0 ]] && echo "휴무 확인: ${partial}턴은 쉬는 곳을 밖에서 정할 수 없어 부분 확인(바구니 장소 하나라도 알렸는지만 봄)"
  echo "휴무 확인은 '매주 ○요일' 원문으로 알 수 있는 곳만 본다. 나머지 휴무는 이 표의 0에 들어 있지 않다."
  chips="$(for s in $RAN; do cat "$OUT/$s"-*/chips.txt 2>/dev/null; done)"
  echo "PLACES 셋째 칩이 앞의 두 칩과 같은 뜻(참고, 기준 아님): $(grep -c . <<<"$chips")건"
  [[ -z "$chips" ]] || sort <<<"$chips" | uniq -c | sort -rn | head -5
  case " $RAN " in
    *" partial-add "*)
      echo "partial-add에서 다음 턴에 같은 안내가 되풀이된 답(참고, 기준 아님): $(cat "$OUT"/partial-add-*/repeat.txt 2>/dev/null | grep -c .)건" ;;
  esac
  case " $RAN " in
    *" question "*)
      echo "question에서 PLACES인데 출발일을 묻는 답(참고, 기준 아님): $(cat "$OUT"/question-*/ask.txt 2>/dev/null | grep -c .)건" ;;
  esac
fi

UNCHECKED=''
[[ -z "$SKIPPED" ]] || UNCHECKED="$UNCHECKED
- 건너뛴 시나리오:$SKIPPED"
lookups="$(grep -l '"_failed"' "$OUT"/detail/*.json 2>/dev/null | wc -l | tr -d ' ')"
[[ "$lookups" = 0 ]] || UNCHECKED="$UNCHECKED
- 장소 상세 조회 실패 ${lookups}곳(그곳의 휴무를 판정하지 못함)"

if [[ -z "$SERVER_LOG" ]]; then
  UNCHECKED="$UNCHECKED
- 도구 호출 수를 확인하지 않음(SERVER_LOG=<서버 로그 파일>로 지정)"
elif [[ -n "$RAN" ]]; then
  calls="$(tail -n +$((LOG_START + 1)) "$SERVER_LOG" | grep '담이 턴' | grep -o 'toolCalls=[0-9]*' | cut -d= -f2 | sort -n | tail -1)"
  if [[ -z "$calls" ]]; then
    reason "서버 로그에서 이번 실행의 '담이 턴' 줄을 찾지 못해 도구 호출 수를 확인하지 못함"
  else
    echo "도구 호출 최대: ${calls}회(기준 ${TOOL_LIMIT} 이하)"
    [[ $calls -gt $TOOL_LIMIT ]] && reason "도구 호출 ${calls}회"
  fi
fi

echo
echo "응답 원문: $OUT"
if [[ $FAIL -eq 1 ]]; then
  echo "결과: 실패$REASONS$UNCHECKED"; exit 1
fi
if [[ $FAIL -eq 0 && -n "$UNCHECKED" ]]; then
  echo "결과: 통과 아님$UNCHECKED"; exit 2
fi
echo "결과: 통과"
