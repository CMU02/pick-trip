package travel_agency.pick_trip.domain.dami.dto.response;

import java.util.List;
import java.util.Map;

/**
 * 담이 대화 응답.
 *
 * @param a2ui A2UI v1.0 메시지 배열. 부품을 만들지 않으면 빈 배열이다.
 */
public record DamiMessageResponse(
        String text,
        DamiMood mood,
        List<DamiPlace> places,
        List<DamiAction> actions,
        List<String> suggestions,
        List<DamiMissing> missing,
        boolean readyToPlan,
        List<Map<String, Object>> a2ui) {

    /** 부품 없는 응답. */
    public DamiMessageResponse(String text, DamiMood mood, List<DamiPlace> places, List<DamiAction> actions,
            List<String> suggestions, List<DamiMissing> missing, boolean readyToPlan) {
        this(text, mood, places, actions, suggestions, missing, readyToPlan, List.of());
    }
}
