package travel_agency.pick_trip.domain.itinerary.client;

import org.springframework.cloud.openfeign.FeignClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import travel_agency.pick_trip.domain.content.client.VisitorStatsFeignConfig;
import travel_agency.pick_trip.domain.itinerary.client.dto.PublicHolidayResponse;

/**
 * 공공데이터포털 "한국천문연구원 특일 정보"(15012690) 클라이언트.
 * 인증키와 응답 형식(결과가 없으면 {@code items} 가 빈 문자열)이 방문자수 API 와 같아 그 설정을 함께 쓴다.
 */
@FeignClient(
        name = "public-holiday",
        url = "${public-holiday.base-url}",
        configuration = VisitorStatsFeignConfig.class
)
public interface PublicHolidayClient {

    /** 한 해의 공휴일. 대체·임시공휴일을 포함하며, 아직 자료가 없는 해는 빈 목록이다. */
    @GetMapping("/getRestDeInfo")
    PublicHolidayResponse getHolidays(@RequestParam int solYear, @RequestParam int numOfRows);
}
