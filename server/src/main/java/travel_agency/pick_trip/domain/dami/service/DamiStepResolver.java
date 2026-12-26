package travel_agency.pick_trip.domain.dami.service;

import java.util.List;
import java.util.Set;
import travel_agency.pick_trip.domain.dami.closed.DamiClosedNotice;
import travel_agency.pick_trip.domain.dami.dto.response.DamiActionType;
import travel_agency.pick_trip.domain.dami.dto.response.DamiStep;
import travel_agency.pick_trip.domain.dami.ui.DamiUiAssembler;

/** 모델에 맡기면 단계가 흔들려서, 이번 턴의 단계를 서버가 순수 함수로 정한다. */
public final class DamiStepResolver {

    static final String DECIDE_MESSAGE = "이걸로 정할게";
    static final String DATE_CHANGE_MESSAGE = "날짜를 바꿀래";
    private static final Set<String> DECIDE_MESSAGES = Set.of("담은 곳으로 정할게", DECIDE_MESSAGE);

    private DamiStepResolver() {}

    /**
     * @param chosenParts   모델이 고른 부품 이름
     * @param closedPending 갈 수 없는 곳이 있고 그대로 두기로 하지 않았다
     * @param keptNow       이번 턴에 그대로 두기로 했다
     */
    public record Input(String message, boolean hasRegion, boolean hasDate, Set<String> basketIds,
                        List<String> placeIds, Set<DamiActionType> actionTypes, Set<String> chosenParts,
                        boolean closedPending, boolean keptNow) {}

    public static DamiStep resolve(Input in) {
        if (!in.hasRegion()) return DamiStep.REGION;
        // 날짜를 바꾸면 휴무가 달라지므로 휴무 단계보다 먼저 본다.
        if (isDateChange(in)) return DamiStep.DATE;
        if (in.closedPending()) return DamiStep.CLOSED;
        if (in.basketIds().size() < DamiReadiness.MIN_PLACES) return DamiStep.PLACES;
        boolean decided = isDecideMessage(in.message());
        // 다 정했다고 하기 전에는 새로 추천한 곳을 고를 기회를 준다.
        if (!decided && !in.keptNow() && !in.basketIds().containsAll(in.placeIds())) return DamiStep.PLACES;
        if (in.hasDate()) return DamiStep.PLAN;
        if (decided || in.chosenParts().contains(DamiUiAssembler.DATE_PICKER)) return DamiStep.DATE;
        return DamiStep.PLACES;
    }

    public static boolean isDecideMessage(String message) {
        return DECIDE_MESSAGES.contains(trimmed(message));
    }

    public static boolean isDateChange(Input in) {
        // 이번 턴에 날짜를 받았다면 이미 바꾼 것이다.
        if (!in.hasDate() || in.actionTypes().contains(DamiActionType.SET_TRIP_DATE)) return false;
        return DATE_CHANGE_MESSAGE.equals(trimmed(in.message()))
                || (in.chosenParts().contains(DamiUiAssembler.DATE_PICKER) && in.placeIds().isEmpty()
                        && !isDecideMessage(in.message()) && !isKeepMessage(in.message()));
    }

    /** 쉬는 곳을 그대로 두겠다는 칩의 말인지. */
    static boolean isKeepMessage(String message) {
        return DamiClosedNotice.KEEP_MESSAGE.equals(trimmed(message));
    }

    private static String trimmed(String message) {
        String text = message.strip();
        return text.endsWith(".") ? text.substring(0, text.length() - 1).strip() : text;
    }
}
