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
import java.util.regex.Matcher;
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

    /*
     * 파서는 일부만 읽어도 parsed 라고 알려서, 못 읽는 말을 골라내는 방식은 늘 빠뜨리는 것이 생긴다.
     * 그래서 거꾸로 아는 말을 모두 지우고도 글자나 숫자가 남으면 연다고 말하지 않는다.
     */
    private static final String DAY = "[월화수목금토일]";
    private static final String DASH = "[~\\-‐‑‒–—―－～∼〜]";
    private static final String LUNAR = "(?:설날|설|추석|명절)";

    /** 공휴일일 때의 예외 조항. 앞뒤 경계까지 맞아야 파서가 대신 쉬는 날을 계산한다. */
    private static final Pattern HOLIDAY_CLAUSE = Pattern.compile("(?<=^|[(,/;※*])\\s*(?:단\\s*,?\\s*)?"
            + "(?:(?:" + DAY + "요일이|휴[무관장]일이)\\s*)?(?:법정\\s*)?공휴일(?:이면|[인일]\\s*(?:경우|때|시)(?:에는|에|는)?),?\\s*"
            + "(?:정상\\s*(?:운영|개관|개장|영업)|(?:그\\s*)?(?:다음\\s*날|익일|다음(?:의)?\\s*(?:첫\\s*(?:번째)?\\s*)?평일)"
            + "(?:\\s*(?:대체\\s*)?(?:휴무|휴관|휴장))?)\\s*(?=[)/;※*]|$)");

    /** 쉬는 날을 가리키는 말. 지우기 전에 파서가 실제로 읽었는지 확인한다. */
    private static final Pattern CLOSING_DAYS = Pattern.compile(
            "\\d{1,2}\\s*(?:월\\s*)?" + DASH + "\\s*\\d{1,2}\\s*월(?!\\s*\\d)"
                    + "|\\d{1,2}\\s*월\\s*\\d{1,2}\\s*일"
                    + "|매주\\s*" + DAY + "(?:요일)?(?:\\s*(?:[,·/]|및|와|과)\\s*" + DAY + "(?:요일)?(?![가-힣]))*"
                    + "|" + DAY + "(?:요일)?\\s*" + DASH + "\\s*" + DAY + "(?:요일)?"
                    + "|" + DAY + "요일"
                    + "|관공서(?:의)?\\s*(?:법정\\s*)?공?휴일|(?:법정\\s*)?공휴일"
                    + "|" + LUNAR + "(?:\\s*[·,]\\s*" + LUNAR + ")*(?:\\s*(?:당일|연휴))?");

    private static final Pattern REST_FILLER = Pattern.compile("^\\s*없[음슴]\\s*$|연중\\s*무휴|(?:휴무일?|쉬는\\s*날)\\s*없음"
            + "|(?:정기\\s*)?(?:휴무|휴관|휴장|휴점|휴업|폐관|쉬는\\s*날)(?:일|입니다)?|매주|매년|및|과|와|단|은|는|에");

    private static final Pattern USE_FILLER = Pattern.compile("연중\\s*무휴|24\\s*시간|제한\\s*없음|상시|개방|운영|이용|가능");

    private static final Pattern LETTER_OR_DIGIT = Pattern.compile("[\\p{L}\\p{N}]");

    private static final Pattern PUBLIC_HOLIDAY = Pattern.compile("공휴일|관공서(?:의)?\\s*휴일");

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
                .distinct()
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
        String restText = plain(detail.getRestDate());

        Verdict verdict;
        // 축제는 열리는 기간을 모르면 휴무일만으로는 여는 날을 말할 수 없다.
        if (category == ContentCategory.FESTIVAL) {
            LocalDate start = eventDate(detail.getEventStartDate());
            LocalDate end = eventDate(detail.getEventEndDate());
            if (start == null || end == null) {
                return UNKNOWN;
            }
            verdict = verdict(dates, date -> date.isBefore(start) || date.isAfter(end) || rest.isClosedOn(date));
        } else if (rest.parsed()) {
            verdict = verdict(dates, rest::isClosedOn);
        } else {
            // 휴무일이 비어 있어도 이용 시간이 '상시 개방' 류면 늘 여는 곳이다.
            return restText.isEmpty() && isAlwaysOpen(detail.getUseTime(), holidays)
                    ? new Verdict(Status.OPEN, List.of())
                    : UNKNOWN;
        }
        // 쉬는 날은 읽은 만큼 말해도 되지만, 연다는 말은 휴무일을 다 알 때만 한다.
        return verdict.status() == Status.OPEN && !isFullyKnown(restText, rest, dates, holidays) ? UNKNOWN : verdict;
    }

    private static boolean isFullyKnown(String restText, OperatingHours rest, List<LocalDate> dates,
                                        Set<LocalDate> holidays) {
        if (restText.isEmpty()) {
            return true;
        }
        // 그해 공휴일 자료가 없으면 파서는 그해의 공휴일 휴무를 조용히 빠뜨린다.
        if (!rest.parsed() || PUBLIC_HOLIDAY.matcher(restText).find() && !coversYears(holidays, dates)) {
            return false;
        }
        // 파서는 예외 조항을 하나만 계산한다.
        if (HOLIDAY_CLAUSE.matcher(restText).results().count() > 1) {
            return false;
        }
        String days = HOLIDAY_CLAUSE.matcher(restText.replace("신정", "1월 1일")).replaceAll(" ");
        String others = CLOSING_DAYS.matcher(days).replaceAll(match ->
                isRead(match.group(), rest, dates, holidays) ? " " : Matcher.quoteReplacement(match.group()));
        return isUnderstood(others, REST_FILLER);
    }

    /** 그 말만 따로 읽은 휴무가 원문 전체를 읽은 결과에도 모두 있는지. 괄호나 앞뒤 말 때문에 빠질 수 있다. */
    private static boolean isRead(String phrase, OperatingHours rest, List<LocalDate> dates, Set<LocalDate> holidays) {
        OperatingHours alone = OperatingHoursParser.parse("", phrase + " 휴무", holidays);
        boolean found = !alone.closedDays().isEmpty() || !alone.closedMonthDays().isEmpty()
                || !alone.closedDates().isEmpty();
        return found
                && rest.closedDays().containsAll(alone.closedDays())
                && rest.closedMonthDays().containsAll(alone.closedMonthDays())
                && rest.closedDates().containsAll(alone.closedDates())
                // 명절 날짜 표가 끝난 뒤의 해는 쉬는 날을 알 수 없다.
                && (alone.closedDates().isEmpty() || coversYears(alone.closedDates(), dates));
    }

    private static boolean coversYears(Set<LocalDate> known, List<LocalDate> dates) {
        return dates.stream().allMatch(date -> known.stream().anyMatch(day -> day.getYear() == date.getYear()));
    }

    private static boolean isUnderstood(String text, Pattern filler) {
        return !LETTER_OR_DIGIT.matcher(filler.matcher(text).replaceAll(" ")).find();
    }

    private static boolean isAlwaysOpen(String useTime, Set<LocalDate> holidays) {
        OperatingHours use = OperatingHoursParser.parse(useTime, "", holidays);
        return use.parsed() && !use.hasHours() && isUnderstood(plain(useTime), USE_FILLER);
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
