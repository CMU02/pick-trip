package travel_agency.pick_trip.infra.ai.dami;

import java.util.List;
import travel_agency.pick_trip.domain.dami.closed.DamiClosedDays.PlaceDays;
import travel_agency.pick_trip.domain.dami.closed.TripPeriod;
import travel_agency.pick_trip.domain.dami.dto.request.DamiMessageRequest;
import travel_agency.pick_trip.domain.dami.service.DamiTools;

/**
 * 담이 한 턴 모델 호출. 구현체는 타임아웃을 {@code DAMI_TIMEOUT}, 그 밖의 실패·빈 응답·해석 실패를
 * {@code DAMI_PROVIDER_FAILED} 의 {@code DamiException} 으로 바꿔 던진다.
 */
public interface DamiAiClient {

    /**
     * 요청 시점의 여행 날짜와 바구니 장소의 휴무. 모델이 도구를 더 부르지 않고 휴무를 말하게 프롬프트에 싣는다.
     *
     * @param period 날짜를 모르면 null
     */
    record ClosedInfo(TripPeriod period, List<PlaceDays> places) {

        public static ClosedInfo none() {
            return new ClosedInfo(null, List.of());
        }
    }

    /** withUi 면 지시문에 여행 부품 안내를 넣어 모델이 ui 를 고르게 한다. */
    DamiModelReply reply(DamiMessageRequest request, DamiTools tools, boolean withUi, ClosedInfo closed);

    // 아래 둘은 DamiService 가 휴무 정보를 넘기기 전까지만 둔다. 그 뒤에는 지운다.
    default DamiModelReply reply(DamiMessageRequest request, DamiTools tools) {
        return reply(request, tools, false);
    }

    default DamiModelReply reply(DamiMessageRequest request, DamiTools tools, boolean withUi) {
        return reply(request, tools, withUi, ClosedInfo.none());
    }
}
