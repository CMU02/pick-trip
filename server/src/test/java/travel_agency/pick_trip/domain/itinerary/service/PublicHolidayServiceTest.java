package travel_agency.pick_trip.domain.itinerary.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.BDDMockito.given;

import feign.FeignException;
import java.time.LocalDate;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import travel_agency.pick_trip.domain.content.client.VisitorStatsFeignConfig;
import travel_agency.pick_trip.domain.itinerary.client.PublicHolidayClient;
import travel_agency.pick_trip.domain.itinerary.client.dto.PublicHolidayResponse;
import travel_agency.pick_trip.domain.itinerary.entity.PublicHoliday;
import travel_agency.pick_trip.domain.itinerary.repository.PublicHolidayRepository;

@SpringBootTest
@DisplayName("PublicHolidayService")
class PublicHolidayServiceTest {

    private static final LocalDate NEW_YEAR = LocalDate.of(2028, 1, 1);
    private static final LocalDate FOUNDATION_DAY = LocalDate.of(2028, 10, 3);

    @MockitoBean private PublicHolidayClient publicHolidayClient;
    @Autowired private PublicHolidayRepository publicHolidayRepository;
    @Autowired private PublicHolidayService publicHolidayService;

    @BeforeEach
    void setUp() {
        publicHolidayRepository.deleteAll();
        publicHolidayRepository.save(new PublicHoliday(NEW_YEAR, "1월1일"));
    }

    @Test
    @DisplayName("받은 공휴일을 저장하고, 그해 목록에서 빠진 날만 지운다.")
    void replaceHolidaysOfYear() throws Exception {
        // given
        LocalDate cancelled = LocalDate.of(2028, 6, 1);
        LocalDate otherYear = LocalDate.of(2027, 1, 1);
        publicHolidayRepository.save(new PublicHoliday(cancelled, "임시공휴일"));
        publicHolidayRepository.save(new PublicHoliday(otherYear, "1월1일"));
        givenResponse("""
                {"response":{"header":{"resultCode":"00","resultMsg":"NORMAL SERVICE."},"body":{"items":{"item":[
                {"dateKind":"01","dateName":"1월1일","isHoliday":"Y","locdate":20280101,"seq":1},
                {"dateKind":"01","dateName":"개천절","isHoliday":"Y","locdate":20281003,"seq":1},
                {"dateKind":"01","dateName":"추석","isHoliday":"Y","locdate":20281003,"seq":2},
                {"dateKind":"01","dateName":"평일","isHoliday":"N","locdate":20281004,"seq":1}
                ]},"numOfRows":100,"pageNo":1,"totalCount":4}}}""");

        // when
        publicHolidayService.collectYear(2028);

        // then
        assertThat(publicHolidayService.findDates()).containsExactlyInAnyOrder(NEW_YEAR, FOUNDATION_DAY, otherYear);
    }

    @Test
    @DisplayName("하루만 있어 배열이 아닌 객체로 온 응답도 읽는다.")
    void readSingleItem() throws Exception {
        // given
        givenResponse("""
                {"response":{"header":{"resultCode":"00"},"body":{"items":{"item":
                {"dateName":"개천절","isHoliday":"Y","locdate":20281003}},"totalCount":1}}}""");

        // when
        publicHolidayService.collectYear(2028);

        // then
        assertThat(publicHolidayService.findDates()).containsExactly(FOUNDATION_DAY);
    }

    @Test
    @DisplayName("아직 자료가 없는 해의 빈 응답에는 저장된 공휴일을 유지한다.")
    void keepStoredHolidaysOnEmptyResponse() throws Exception {
        // given
        givenResponse("""
                {"response":{"header":{"resultCode":"00","resultMsg":"NORMAL SERVICE."},
                "body":{"items":"","numOfRows":100,"pageNo":1,"totalCount":0}}}""");

        // when
        publicHolidayService.collectYear(2028);

        // then
        assertThat(publicHolidayService.findDates()).containsExactly(NEW_YEAR);
    }

    @Test
    @DisplayName("일부만 온 응답에는 저장된 공휴일을 유지한다.")
    void keepStoredHolidaysOnPartialResponse() throws Exception {
        // given
        givenResponse("""
                {"response":{"header":{"resultCode":"00"},"body":{"items":{"item":[
                {"dateName":"개천절","isHoliday":"Y","locdate":20281003}]},"numOfRows":1,"pageNo":1,"totalCount":19}}}""");

        // when
        publicHolidayService.collectYear(2028);

        // then
        assertThat(publicHolidayService.findDates()).containsExactly(NEW_YEAR);
    }

    @Test
    @DisplayName("오류 코드 응답에는 저장된 공휴일을 유지한다.")
    void keepStoredHolidaysOnErrorCode() throws Exception {
        // given
        givenResponse("""
                {"response":{"header":{"resultCode":"22","resultMsg":"LIMITED NUMBER OF SERVICE REQUESTS EXCEEDS ERROR."}}}""");

        // when
        publicHolidayService.collectYear(2028);

        // then
        assertThat(publicHolidayService.findDates()).containsExactly(NEW_YEAR);
    }

    @Test
    @DisplayName("호출이 실패하면 예외 없이 저장된 공휴일을 유지한다.")
    void keepStoredHolidaysOnFailure() {
        // given
        given(publicHolidayClient.getHolidays(anyInt(), anyInt())).willThrow(Mockito.mock(FeignException.class));

        // when
        publicHolidayService.collectYear(2028);

        // then
        assertThat(publicHolidayService.findDates()).containsExactly(NEW_YEAR);
    }

    /** 실제 Feign 디코더로 읽어 빈 문자열·단일 객체 응답까지 확인한다. */
    private void givenResponse(String json) throws Exception {
        PublicHolidayResponse response = (PublicHolidayResponse) new VisitorStatsFeignConfig().visitorStatsDecoder()
                .decode(feign.Response.builder()
                        .status(200)
                        .request(feign.Request.create(
                                feign.Request.HttpMethod.GET, "/", java.util.Map.of(), null, null, null))
                        .body(json, java.nio.charset.StandardCharsets.UTF_8)
                        .build(), PublicHolidayResponse.class);
        given(publicHolidayClient.getHolidays(eq(2028), anyInt())).willReturn(response);
    }
}
