package travel_agency.pick_trip.domain.itinerary.client.dto;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import java.util.List;
import travel_agency.pick_trip.domain.content.client.dto.TourApiResponse;

/** 특일 정보 {@code /getRestDeInfo} 응답. 공공데이터포털 공통 {@code response.header/body} 구조다. */
@JsonIgnoreProperties(ignoreUnknown = true)
public record PublicHolidayResponse(Response response) implements TourApiResponse {

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Response(Header header, Body body) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Header(String resultCode, String resultMsg) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Body(Items items, int totalCount) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Items(List<Item> item) {}

    /** @param locdate {@code 20270301} 형식의 날짜 */
    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Item(String dateName, String isHoliday, String locdate) {}

    /** 응답이 비어 있어도 안전하게 빈 목록을 반환한다. */
    public List<Item> items() {
        if (response == null
                || response.body() == null
                || response.body().items() == null
                || response.body().items().item() == null) {
            return List.of();
        }
        return response.body().items().item();
    }

    /** 전체 결과 수와 받은 수가 다르면 true. */
    public boolean isPartial() {
        return response != null && response.body() != null && items().size() != response.body().totalCount();
    }

    @Override
    public String resultCode() {
        return response != null && response.header() != null ? response.header().resultCode() : null;
    }

    @Override
    public String resultMsg() {
        return response != null && response.header() != null ? response.header().resultMsg() : null;
    }
}
