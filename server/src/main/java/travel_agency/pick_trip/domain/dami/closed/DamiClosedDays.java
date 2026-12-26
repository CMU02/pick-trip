package travel_agency.pick_trip.domain.dami.closed;

import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.Collection;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;
import java.util.function.Predicate;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import travel_agency.pick_trip.domain.content.entity.ContentCategory;
import travel_agency.pick_trip.domain.content.entity.ContentDetail;
import travel_agency.pick_trip.domain.content.entity.TravelContent;
import travel_agency.pick_trip.domain.content.repository.ContentDetailRepository;
import travel_agency.pick_trip.domain.content.repository.TravelContentRepository;
import travel_agency.pick_trip.domain.dami.service.DamiText;
import travel_agency.pick_trip.domain.itinerary.scheduling.OperatingHours;
import travel_agency.pick_trip.domain.itinerary.scheduling.OperatingHoursParser;
import travel_agency.pick_trip.domain.itinerary.service.PublicHolidayService;

/** 여행 날짜에 장소가 쉬는지 콘텐츠 DB만으로 계산한다. */
@Component
@RequiredArgsConstructor
public class DamiClosedDays {

    private static final Pattern HTML_TAG = Pattern.compile("<[^>]*>");
    private static final int REST_DATE_MAX = 40;

    public enum Status { OPEN, SOME_CLOSED, ALL_CLOSED, UNKNOWN }

    /** @param status 여행 기간을 모르면 null */
    public record PlaceDays(String contentId, String title, Status status, List<LocalDate> closedOn, String restDate) {}

    private record Verdict(Status status, List<LocalDate> closedOn) {}

    private static final Verdict UNKNOWN = new Verdict(Status.UNKNOWN, List.of());

    private final TravelContentRepository contentRepository;
    private final ContentDetailRepository detailRepository;
    private final PublicHolidayService publicHolidayService;

    /** 받은 ID 순서를 지키고 DB에 없는 ID는 뺀다. */
    public List<PlaceDays> check(Collection<String> contentIds, TripPeriod period) {
        Map<String, TravelContent> contents = contentRepository.findAllById(contentIds).stream()
                .collect(Collectors.toMap(TravelContent::getSourceContentId, Function.identity()));
        Map<String, ContentDetail> details = detailRepository.findAllById(contentIds).stream()
                .collect(Collectors.toMap(ContentDetail::getSourceContentId, Function.identity()));
        Set<LocalDate> holidays = period == null ? Set.of() : publicHolidayService.findDates();

        return contentIds.stream()
                .map(contents::get)
                .filter(Objects::nonNull)
                .map(content -> placeDays(content, details.get(content.getSourceContentId()), period, holidays))
                .toList();
    }

    /** 여행 내내 쉬는 장소의 ID. 기간을 모르면 비어 있다. */
    public Set<String> closedThroughout(Collection<String> contentIds, TripPeriod period) {
        return check(contentIds, period).stream()
                .filter(place -> place.status() == Status.ALL_CLOSED)
                .map(PlaceDays::contentId)
                .collect(Collectors.toCollection(LinkedHashSet::new));
    }

    private PlaceDays placeDays(TravelContent content, ContentDetail detail, TripPeriod period,
                                Set<LocalDate> holidays) {
        Verdict verdict = period == null
                ? new Verdict(null, List.of())
                : judge(content.getCategory(), detail, period.dates(), holidays);
        return new PlaceDays(content.getSourceContentId(), content.getTitle(), verdict.status(), verdict.closedOn(),
                detail == null ? null : shortRestDate(detail.getRestDate()));
    }

    private Verdict judge(ContentCategory category, ContentDetail detail, List<LocalDate> dates,
                          Set<LocalDate> holidays) {
        if (detail == null) {
            return UNKNOWN;
        }
        OperatingHours rest = OperatingHoursParser.parse("", detail.getRestDate(), holidays);

        // 축제는 열리는 기간을 모르면 휴무일만으로는 여는 날을 말할 수 없다.
        if (category == ContentCategory.FESTIVAL) {
            LocalDate start = eventDate(detail.getEventStartDate());
            LocalDate end = eventDate(detail.getEventEndDate());
            if (start == null || end == null) {
                return UNKNOWN;
            }
            return verdict(dates, date -> date.isBefore(start) || date.isAfter(end) || rest.isClosedOn(date));
        }
        if (rest.parsed()) {
            return verdict(dates, rest::isClosedOn);
        }
        // 휴무일이 비어 있어도 이용 시간이 '상시 개방' 류면 늘 여는 곳이다.
        if (plain(detail.getRestDate()).isEmpty()) {
            OperatingHours use = OperatingHoursParser.parse(detail.getUseTime(), "", holidays);
            if (use.parsed() && !use.hasHours()) {
                return new Verdict(Status.OPEN, List.of());
            }
        }
        return UNKNOWN;
    }

    private static Verdict verdict(List<LocalDate> dates, Predicate<LocalDate> isClosed) {
        List<LocalDate> closedOn = dates.stream().filter(isClosed).toList();
        Status status = closedOn.isEmpty() ? Status.OPEN
                : closedOn.size() == dates.size() ? Status.ALL_CLOSED : Status.SOME_CLOSED;
        return new Verdict(status, closedOn);
    }

    /** 저장된 yyyyMMdd 를 날짜로 바꾼다. 비었거나 해석할 수 없으면 null. */
    private static LocalDate eventDate(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        try {
            return LocalDate.parse(value.strip(), DateTimeFormatter.BASIC_ISO_DATE);
        } catch (DateTimeParseException e) {
            return null;
        }
    }

    private static String plain(String raw) {
        return raw == null ? "" : DamiText.flatten(HTML_TAG.matcher(raw).replaceAll(" ").replace("&nbsp;", " "));
    }

    private static String shortRestDate(String raw) {
        String text = plain(raw);
        if (text.codePointCount(0, text.length()) > REST_DATE_MAX) {
            text = text.substring(0, text.offsetByCodePoints(0, REST_DATE_MAX));
        }
        return text.isEmpty() ? null : text;
    }
}
