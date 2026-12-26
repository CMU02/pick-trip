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
 * @param period  적용 뒤의 여행 기간. 모르면 null 이고 이때 titles 는 비어 있다
 * @param kept    앞선 턴에 그대로 두기로 했다
 * @param keptNow 이번 턴에 그대로 두기로 했다
 */
record DamiClosure(List<String> titles, TripPeriod period, List<DamiHistoryTurn> history, boolean kept,
                   boolean keptNow) {

    /** 날짜나 바구니를 바꾸는 action. 쉬는 곳이 달라질 수 있다. */
    static final Set<DamiActionType> TRIP_CHANGES = Collections.unmodifiableSet(EnumSet.of(DamiActionType.SET_TRIP_DATE,
            DamiActionType.SET_REGION, DamiActionType.ADD_PLACES, DamiActionType.REMOVE_PLACE));

    /** @param proposed 모델이 낸 action. 검증에서 버려졌어도 바꾸려 한 것이라 그대로 두기로 보지 않는다 */
    static DamiClosure of(List<String> titles, TripPeriod period, List<DamiHistoryTurn> history, String message,
                          Set<String> chosenParts, Set<DamiActionType> proposed) {
        boolean kept = DamiClosedNotice.kept(titles, period, history);
        boolean told = !titles.isEmpty()
                && titles.stream().allMatch(title -> DamiClosedNotice.toldInHistory(title, period, history));
        // 이미 그대로 두기로 했으면 일정 미리보기는 흔한 답이라 새로 정한 것이 아니다.
        boolean choseToKeep = DamiStepResolver.isKeepMessage(message)
                || !kept && chosenParts.contains(DamiUiAssembler.PLAN_PREVIEW)
                        && Collections.disjoint(proposed, TRIP_CHANGES);
        return new DamiClosure(titles, period, history, kept, told && choseToKeep);
    }

    /** 쉬는 곳을 어떻게 할지 아직 정하지 않았다. */
    boolean pending() {
        return !titles.isEmpty() && !kept && !keptNow;
    }

    List<String> untoldInHistory() {
        return titles.stream().filter(title -> !DamiClosedNotice.toldInHistory(title, period, history)).toList();
    }
}
