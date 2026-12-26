package travel_agency.pick_trip.domain.dami.dto.response;

import java.util.List;
import java.util.Map;

/**
 * 담이 대화 응답.
 *
 * @param a2ui          A2UI v1.0 메시지 배열. 부품을 만들지 않으면 빈 배열이다.
 * @param conditions    이번 답을 고를 때 쓴 조건. {@link DamiCondition} 선언 순서이며 없으면 빈 배열이다.
 * @param companionNote 이번 메시지로 알게 된, 고를 말에 없는 동행("친구들과"). 없으면 null 이다.
 * @param step          서버가 정한 이번 답의 단계. 앱은 이 값으로 버튼을 고른다.
 */
public record DamiMessageResponse(
        String text,
        DamiMood mood,
        List<DamiPlace> places,
        List<DamiAction> actions,
        List<String> suggestions,
        List<DamiMissing> missing,
        boolean readyToPlan,
        List<Map<String, Object>> a2ui,
        List<DamiCondition> conditions,
        String companionNote,
        DamiStep step) {

    /** 부품 없는 응답. */
    public DamiMessageResponse(String text, DamiMood mood, List<DamiPlace> places, List<DamiAction> actions,
            List<String> suggestions, List<DamiMissing> missing, boolean readyToPlan) {
        this(text, mood, places, actions, suggestions, missing, readyToPlan, List.of(), List.of(), null, null);
    }
}
