package travel_agency.pick_trip.infra.ai.dami;

import travel_agency.pick_trip.domain.dami.dto.request.DamiMessageRequest;
import travel_agency.pick_trip.domain.dami.service.DamiTools;

/**
 * 담이 한 턴 모델 호출. 구현체는 타임아웃을 {@code DAMI_TIMEOUT}, 그 밖의 실패·빈 응답·해석 실패를
 * {@code DAMI_PROVIDER_FAILED} 의 {@code DamiException} 으로 바꿔 던진다.
 */
public interface DamiAiClient {

    DamiModelReply reply(DamiMessageRequest request, DamiTools tools);

    /** withUi 면 지시문에 여행 부품 안내를 넣어 모델이 ui 를 고르게 한다. 부품을 모르는 구현은 기존 호출과 같다. */
    default DamiModelReply reply(DamiMessageRequest request, DamiTools tools, boolean withUi) {
        return reply(request, tools);
    }
}
