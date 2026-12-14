package travel_agency.pick_trip.infra.ai.dami;

import com.fasterxml.jackson.annotation.JsonPropertyDescription;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.List;
import java.util.Locale;
import travel_agency.pick_trip.domain.basket.entity.Priority;
import travel_agency.pick_trip.domain.basket.entity.TravelCondition;
import travel_agency.pick_trip.domain.dami.dto.response.DamiAction;
import travel_agency.pick_trip.domain.dami.dto.response.DamiActionType;
import travel_agency.pick_trip.domain.dami.dto.response.DamiMood;
import travel_agency.pick_trip.domain.itinerary.scheduling.TravelMode;

/** 모델이 낸 한 턴 답. 서버가 장소 카드·action·준비 상태를 다시 검증해 응답을 만든다. */
public record DamiModelReply(
        String text,
        DamiMood mood,
        List<ModelPlace> places,
        List<ModelAction> actions,
        List<String> suggestions) {

    public record ModelPlace(String contentId, String reason) {}

    /**
     * 모델이 낸 action. 모델이 형식을 어겨도 답 전체가 502로 실패하지 않게 날짜·숫자·시각·companion 은 문자열로 받는다.
     * companion 을 enum 으로 받으면 모르는 값도 null(=동행 해제)로 읽혀
     * 사용자가 말하지 않은 해제가 일어나기 때문이다.
     */
    public record ModelAction(
            DamiActionType type,
            String region,
            @JsonPropertyDescription("SET_TRIP_DATE일 때 시작일 yyyy-MM-dd. 다른 action은 null")
            String startDate,
            @JsonPropertyDescription("SET_TRIP_DATE일 때 박 수(0~30 정수). 다른 action은 null")
            String nights,
            @JsonPropertyDescription("SET_COMPANION일 때 WITH_CHILD, WITH_PARENTS, WHOLE_FAMILY 중 하나. 동행을 지우려면 null")
            String companion,
            List<TravelCondition> styles,
            List<TravelMode> travelModes,
            List<String> contentIds,
            @JsonPropertyDescription("SET_PRIORITY일 때 MUST_VISIT, PREFERRED, OPTIONAL 중 하나. 다른 action은 null")
            Priority priority,
            @JsonPropertyDescription("SET_STAY_MINUTES일 때 머무는 시간(분, 10~480 정수). 다른 action은 null")
            String stayMinutes,
            @JsonPropertyDescription("SET_DEPART_TIME일 때 첫째 날 출발 시각 HH:mm(05:00~18:00). 다른 action은 null")
            String departTime) {

        private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("H:mm[:ss]");

        /**
         * JSON null 은 해제, 아는 값은 설정이다. SET_COMPANION 의 모르는 값·빈 문자열은 action 을 버린다(null).
         * nights·stayMinutes·departTime 이 "2박"·"2시간"·"10시" 같은 값이면 그 action 만 버린다.
         * startDate 를 해석 못 하면 null 로 두어 검증기가 SET_TRIP_DATE 를 버린다.
         */
        public DamiAction toAction() {
            TravelCondition parsed = parseCompanion(companion);
            if (type == DamiActionType.SET_COMPANION && companion != null && parsed == null) {
                return null;
            }
            LocalTime time = parseTime(departTime);
            if (type == DamiActionType.SET_DEPART_TIME && time == null) {
                return null;
            }
            Integer nightCount = parseInteger(nights);
            if (type == DamiActionType.SET_TRIP_DATE && nightCount == null) {
                return null;
            }
            Integer minutes = parseInteger(stayMinutes);
            if (type == DamiActionType.SET_STAY_MINUTES && minutes == null) {
                return null;
            }
            return new DamiAction(type, region, parseDate(startDate), nightCount, parsed, styles, travelModes,
                    contentIds, priority, minutes, time);
        }

        /** yyyy-MM-dd 만 받는다. "내일"·"2026.12.20" 은 null. */
        private static LocalDate parseDate(String value) {
            if (value == null || value.isBlank()) {
                return null;
            }
            try {
                return LocalDate.parse(value.strip());
            } catch (DateTimeParseException e) {
                return null;
            }
        }

        /** H:mm, HH:mm, HH:mm:ss 를 받는다. 해석 못 하면 null. */
        private static LocalTime parseTime(String value) {
            if (value == null || value.isBlank()) {
                return null;
            }
            try {
                return LocalTime.parse(value.strip(), TIME);
            } catch (DateTimeParseException e) {
                return null;
            }
        }

        /** 정수만 받는다. "2박"·"2시간"·"기본"·"90.5" 는 null. */
        private static Integer parseInteger(String value) {
            if (value == null || value.isBlank()) {
                return null;
            }
            try {
                return Integer.valueOf(value.strip());
            } catch (NumberFormatException e) {
                return null;
            }
        }

        private static TravelCondition parseCompanion(String value) {
            if (value == null || value.isBlank()) {
                return null;
            }
            try {
                return TravelCondition.valueOf(value.strip().toUpperCase(Locale.ROOT));
            } catch (IllegalArgumentException e) {
                return null;
            }
        }
    }
}
