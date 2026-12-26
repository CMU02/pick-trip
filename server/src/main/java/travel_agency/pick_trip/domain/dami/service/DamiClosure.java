package travel_agency.pick_trip.domain.dami.service;

import java.util.Collections;
import java.util.EnumSet;
import java.util.List;
import java.util.Set;
import travel_agency.pick_trip.domain.dami.closed.DamiClosedNotice;
import travel_agency.pick_trip.domain.dami.closed.TripPeriod;
import travel_agency.pick_trip.domain.dami.dto.request.DamiHistoryTurn;
import travel_agency.pick_trip.domain.dami.dto.response.DamiActionType;
import travel_agency.pick_trip.domain.dami.ui.DamiUiAssembler;

/**
 * 이번 턴을 적용한 뒤에도 여행 내내 쉬는 바구니 장소와, 그곳을 그대로 두기로 했는지.
 *
 * @param titles  쉬는 곳의 이름. 없으면 비어 있다
 * @param untold  그중 알려야 하는 곳. 알린 적이 없거나 이번 턴에 새로 쉬게 됐다
 * @param period  적용 뒤의 여행 기간. 모르면 null 이고 이때 titles 는 비어 있다
 * @param kept    앞선 턴에 그대로 두기로 했다
 * @param keptNow 이번 턴에 그대로 두기로 했다
 */
record DamiClosure(List<String> titles, List<String> untold, TripPeriod period, boolean kept, boolean keptNow) {

    /** 날짜나 바구니를 바꾸는 action. 쉬는 곳이 달라질 수 있다. */
    static final Set<DamiActionType> TRIP_CHANGES = Collections.unmodifiableSet(EnumSet.of(DamiActionType.SET_TRIP_DATE,
            DamiActionType.SET_REGION, DamiActionType.ADD_PLACES, DamiActionType.REMOVE_PLACE));

    /**
     * @param newlyClosed 이번 턴의 변경으로 쉬게 된 곳. 날짜를 옮겼다가 되돌아온 것일 수 있어, 예전에 알렸거나
     *                    그대로 두기로 했어도 다시 알리고 묻는다
     * @param modelText   모델의 말. 칩과 다르게 말한 "그대로 두자"를 모델이 정해진 문장으로 받았는지 본다
     * @param proposed    모델이 낸 action. 검증에서 버려졌어도 바꾸려 한 것이라 그대로 두기로 보지 않는다
     */
    static DamiClosure of(List<String> titles, Set<String> newlyClosed, TripPeriod period,
                          List<DamiHistoryTurn> history, String message, String modelText,
                          Set<String> chosenParts, Set<DamiActionType> proposed) {
        List<String> untold = titles.stream().filter(title -> newlyClosed.contains(title)
                || !DamiClosedNotice.toldInHistory(title, period, history)).toList();
        boolean told = !titles.isEmpty() && untold.isEmpty();
        boolean kept = told && DamiClosedNotice.kept(titles, period, history);
        // 이미 그대로 두기로 했으면 일정 미리보기는 흔한 답이라 새로 정한 것이 아니다.
        boolean choseToKeep = DamiStepResolver.isKeepMessage(message)
                || !kept && Collections.disjoint(proposed, TRIP_CHANGES)
                        && (chosenParts.contains(DamiUiAssembler.PLAN_PREVIEW) || acceptsKeep(message, modelText));
        return new DamiClosure(titles, untold, period, kept, told && choseToKeep);
    }

    /** 바꿔 달라는 말에 답했거나 바꿀지 다시 묻는 답이면, 정해진 문장이 있어도 모델이 잘못 쓴 것이다. */
    private static boolean acceptsKeep(String message, String modelText) {
        return modelText.strip().startsWith(DamiClosedNotice.KEEP_TEXT) && !DamiClosedNotice.asksChange(modelText)
                && !message.strip().startsWith(DamiTurnWords.SWAP_CLOSED);
    }

    /** 쉬는 곳을 어떻게 할지 아직 정하지 않았다. */
    boolean pending() {
        return !titles.isEmpty() && !kept && !keptNow;
    }
}
