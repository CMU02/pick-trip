package travel_agency.pick_trip.infra.ai.dami;

import com.fasterxml.jackson.annotation.JsonPropertyDescription;
import com.fasterxml.jackson.annotation.JsonPropertyOrder;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import org.jspecify.annotations.Nullable;
import tools.jackson.core.JacksonException;
import tools.jackson.core.JsonParser;
import tools.jackson.databind.DeserializationContext;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ValueDeserializer;
import tools.jackson.databind.annotation.JsonDeserialize;
import travel_agency.pick_trip.domain.basket.entity.Priority;
import travel_agency.pick_trip.domain.basket.entity.TravelCondition;
import travel_agency.pick_trip.domain.dami.dto.response.DamiAction;
import travel_agency.pick_trip.domain.dami.dto.response.DamiActionType;
import travel_agency.pick_trip.domain.dami.dto.response.DamiCondition;
import travel_agency.pick_trip.domain.dami.dto.response.DamiMood;
import travel_agency.pick_trip.domain.itinerary.scheduling.TravelMode;

/**
 * 모델이 낸 한 턴 답. 서버가 장소 카드·action·준비 상태를 다시 검증해 응답을 만든다.
 * 구조화 출력 스키마는 이 record 에서 만든다({@link DamiReplySchema}). 모델이 null 로 둘 수 있는 필드에는
 * {@code @Nullable} 을 붙인다. 다만 null 을 허용하는 필드 수에 상한이 있어, 새 필드는 붙이지 않고 빈 문자열·빈 배열을
 * 쓰게 한 뒤 서버가 null 로 바꾼다.
 */
public record DamiModelReply(
        String text,
        DamiMood mood,
        List<ModelPlace> places,
        List<ModelAction> actions,
        List<String> suggestions,
        @JsonDeserialize(using = LenientUiDeserializer.class)
        List<ModelUiBlock> ui,
        @JsonPropertyDescription(COMPANION_NOTE_DESCRIPTION)
        String companionNote,
        @JsonPropertyDescription(CONDITIONS_DESCRIPTION)
        List<ModelCondition> conditions) {

    static final String COMPANION_NOTE_DESCRIPTION =
            "이번 메시지로 알게 된, 고를 말에 없는 동행(20자 이내 한 줄, 예: 친구들과). 없으면 빈 문자열";
    static final String CONDITIONS_DESCRIPTION =
            "이번 답의 장소를 고를 때 실제로 쓴 여행 조건. 가정으로만 쓴 조건은 뺀다. 없으면 빈 배열";

    /** 모델이 고를 수 있는 조건. 지도 범위와 지역은 서버가 정하므로 없다. 이름은 {@link DamiCondition} 과 같다. */
    public enum ModelCondition {
        TRIP_DATE, COMPANION, TRAVEL_MODES, STYLES;

        public DamiCondition toCondition() {
            return DamiCondition.valueOf(name());
        }
    }

    /** 동행 말과 쓴 조건이 없는 답. */
    public DamiModelReply(String text, DamiMood mood, List<ModelPlace> places, List<ModelAction> actions,
            List<String> suggestions, List<ModelUiBlock> ui) {
        this(text, mood, places, actions, suggestions, ui, null, null);
    }

    /** 부품 안내를 쓰지 않는 호출(구버전 앱·설정 꺼짐)과 기존 테스트용. ui 는 null 이다. */
    public DamiModelReply(String text, DamiMood mood, List<ModelPlace> places, List<ModelAction> actions,
            List<String> suggestions) {
        this(text, mood, places, actions, suggestions, null);
    }

    // 항목의 마지막 필드가 긴 문장이면 배열이 첫 항목에서 끝날 수 있어, 짧은 contentId 를 뒤에 쓰게 한다.
    @JsonPropertyOrder({"reason", "contentId"})
    public record ModelPlace(String contentId, String reason) {}

    /**
     * 모델이 고른 여행 부품 하나. 모델이 형식을 어겨도 답 전체가 실패하지 않게 모든 필드를 문자열 그대로 받는다.
     * 부품 이름·id·문장 규칙 검증은 조립 단계에서 하고, 어긋난 부품만 버린다.
     */
    public record ModelUiBlock(
            @JsonPropertyDescription("PlaceCard, DatePicker, CompanionPicker, PlaceCompare, PlanPreview, AskDami, "
                    + "PrimaryButton 중 하나")
            String component,
            @JsonPropertyDescription("PlaceCompare일 때 비교할 두 곳의 contentId. 다른 부품은 null")
            @Nullable List<String> contentIds,
            @JsonPropertyDescription("PlaceCompare일 때 권하는 곳의 contentId(contentIds 중 하나). 다른 부품은 null")
            @Nullable String recommendId,
            @JsonPropertyDescription("PlaceCompare일 때 권하는 이유(40자 이내 한 줄). 다른 부품은 null")
            @Nullable String reason,
            @JsonPropertyDescription("AskDami일 때 사용자가 이어서 물어볼 질문(30자 이내 한 줄). 다른 부품은 null")
            @Nullable String question) {}

    /**
     * ui 는 덧붙이는 부품이라 형식이 어긋나도 text·places·actions 까지 502로 버리지 않는다.
     * 배열이 아니면 null(부품 없음), 배열이면 ModelUiBlock 으로 바뀌는 원소만 남긴다.
     * 역직렬화에만 쓰이므로 모델이 보는 출력 스키마는 바뀌지 않는다.
     */
    static class LenientUiDeserializer extends ValueDeserializer<List<ModelUiBlock>> {

        @Override
        public List<ModelUiBlock> deserialize(JsonParser p, DeserializationContext ctxt) {
            JsonNode node = ctxt.readTree(p);
            if (node == null || !node.isArray()) {
                return null;
            }
            List<ModelUiBlock> blocks = new ArrayList<>();
            for (JsonNode element : node) {
                if (!element.isObject()) {
                    continue;
                }
                try {
                    blocks.add(ctxt.readTreeAsValue(element, ModelUiBlock.class));
                } catch (JacksonException e) {
                    // 어긋난 부품 하나만 버린다. 원문은 남기지 않는다.
                }
            }
            return blocks;
        }
    }

    /**
     * 모델이 낸 action. 모델이 형식을 어겨도 답 전체가 502로 실패하지 않게 날짜·숫자·시각·companion 은 문자열로 받는다.
     * companion 을 enum 으로 받으면 모르는 값도 null(=동행 해제)로 읽혀
     * 사용자가 말하지 않은 해제가 일어나기 때문이다. 스키마에서도 enum 으로 좁히지 않는다. 좁히면 모델이 "친구"를
     * 버려질 값으로 쓰지 못하고 null(해제)이나 엉뚱한 동행을 고르게 된다.
     * 모델은 스키마 순서대로 쓰므로 type 을 먼저 정하게 하고, 긴 문장인 reason 은 마지막에 두지 않는다({@link ModelPlace}).
     */
    @JsonPropertyOrder({"type", "reason"})
    public record ModelAction(
            DamiActionType type,
            @Nullable String region,
            @JsonPropertyDescription("SET_TRIP_DATE일 때 시작일 yyyy-MM-dd. 다른 action은 null")
            @Nullable String startDate,
            @JsonPropertyDescription("SET_TRIP_DATE일 때 박 수(0~30 정수). 다른 action은 null")
            @Nullable String nights,
            @JsonPropertyDescription("SET_COMPANION일 때 WITH_CHILD, WITH_PARENTS, WHOLE_FAMILY 중 하나. 동행을 지우려면 null")
            @Nullable String companion,
            @Nullable List<TravelCondition> styles,
            @Nullable List<TravelMode> travelModes,
            @Nullable List<String> contentIds,
            @JsonPropertyDescription("SET_PRIORITY일 때 MUST_VISIT, PREFERRED, OPTIONAL 중 하나. 다른 action은 null")
            @Nullable Priority priority,
            @JsonPropertyDescription("SET_STAY_MINUTES일 때 머무는 시간(분, 10~480 정수). 다른 action은 null")
            @Nullable String stayMinutes,
            @JsonPropertyDescription("SET_DEPART_TIME일 때 첫째 날 출발 시각 HH:mm(05:00~18:00). 다른 action은 null")
            @Nullable String departTime,
            @JsonPropertyDescription("바꾼 이유(60자 이내 한 줄). 없으면 빈 문자열")
            String reason) {

        /** 이유 없는 action. */
        public ModelAction(DamiActionType type, String region, String startDate, String nights, String companion,
                List<TravelCondition> styles, List<TravelMode> travelModes, List<String> contentIds, Priority priority,
                String stayMinutes, String departTime) {
            this(type, region, startDate, nights, companion, styles, travelModes, contentIds, priority, stayMinutes,
                    departTime, null);
        }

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
                    contentIds, priority, minutes, time, reason);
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
