package travel_agency.pick_trip.infra.ai.dami;

import java.util.List;
import travel_agency.pick_trip.domain.dami.dto.response.DamiAction;
import travel_agency.pick_trip.domain.dami.dto.response.DamiMood;

/** 모델이 낸 한 턴 답. 서버가 장소 카드·action·준비 상태를 다시 검증해 응답을 만든다. */
public record DamiModelReply(
        String text,
        DamiMood mood,
        List<ModelPlace> places,
        List<DamiAction> actions,
        List<String> suggestions) {

    public record ModelPlace(String contentId, String reason) {}
}
