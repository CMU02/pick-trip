package travel_agency.pick_trip.domain.content.adapter;

import lombok.Getter;
import travel_agency.pick_trip.domain.content.dto.response.ContentDetailResponse;
import travel_agency.pick_trip.gloal.error.ErrorCode;
import travel_agency.pick_trip.gloal.error.exception.ContentException;

/**
 * 공통 정보는 받았지만 소개나 사진 정보가 오류로 온 상세. 예외는 캐시되지 않으므로,
 * 저장된 장소가 없을 때 받은 만큼({@code partial}) 보여 주면서도 24시간 캐시에는 남지 않는다.
 */
@Getter
public class PartialContentDetailException extends ContentException {

    private final transient ContentDetailResponse partial;

    PartialContentDetailException(ContentDetailResponse partial) {
        super(ErrorCode.CONTENT_PROVIDER_FAILED);
        this.partial = partial;
    }
}
