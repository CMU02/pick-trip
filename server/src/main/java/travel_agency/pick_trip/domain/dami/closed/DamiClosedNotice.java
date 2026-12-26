package travel_agency.pick_trip.domain.dami.closed;

import java.time.LocalDate;
import java.time.format.TextStyle;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import travel_agency.pick_trip.domain.dami.closed.DamiClosedDays.PlaceDays;
import travel_agency.pick_trip.domain.dami.closed.DamiClosedDays.Status;
import travel_agency.pick_trip.domain.dami.dto.request.DamiHistoryTurn;

/** 서버는 대화를 저장하지 않아, 휴무를 알렸는지와 그대로 두기로 했는지를 지난 답의 글자로만 안다. */
public final class DamiClosedNotice {

    public static final String KEEP_TEXT = "쉬는 곳은 그대로 둘게요.";
    public static final String KEEP_MESSAGE = "그대로 둘래";

    private static final Pattern SENTENCE_END = Pattern.compile("(?<=[요다까])[.!?]\\s*");
    private static final String TAIL = " 쉬어요. 비슷한 곳으로 바꿀까요, 날짜를 옮길까요?";
    /** 바꿀지 다시 묻는 말. TAIL 도 이 말을 담는다. */
    private static final Pattern ASKS_CHANGE = Pattern.compile("(?:바꿀|옮길)까요");
    // "아쉽다"와 "쉽다", "쉬운"은 쉰다는 말이 아니다. "쉬지 않아요", "안 쉬어요", "휴무가 아니에요"는 연다는 말이다.
    private static final String CLOSED = "(?<!아)(?<!(?<!동)안 ?)(?:쉬(?![운워]|지[는도]? ?않|는 ?날[이은도]? ?(?:없|아[니닌닙]))|쉽(?=니)|쉰|쉴)"
            + "|휴무(?!일?[이가은는도]? ?(?:없|아[니닌닙]))";
    private static final Pattern CLOSED_WORD = Pattern.compile(CLOSED);

    // "부석사"가 "부석사 박물관"이나 "부석사가든"에 묻어 알린 것으로 잡히지 않게 이름 뒤를 본다.
    // 놓치면 같은 안내가 한 번 더 나갈 뿐이지만, 잘못 잡으면 휴무를 끝내 알리지 못해 좁게 받는다.
    private static final String NAME_END = "(?:"
            // 조사가 붙고 거기서 낱말이 끝난다.
            + "(?:은|는|이|가|도|만|와|과|랑|이랑|하고|을|를|의|에|에는|에도|에서|에서는|나|이나|까지|부터|처럼)(?![\\p{L}\\p{N}])"
            // 쉼표, 마침표처럼 이름이 이어질 수 없는 것이 온다.
            + "|(?!\\s*[\\p{L}\\p{N}(])"
            // 띄어 쓴 뒤에는 이름이 아닌 것이 분명한 말만 받는다. 기간 문구는 %s 자리에 넣는다.
            + "|(?=\\s+(?:%s|역시|모두|" + CLOSED + ")))";

    /** 긴 여행에 짧은 축제가 끼면 쉬는 날이 많다. 답이 길어지지 않게 나머지는 수로만 적는다. */
    private static final int MAX_DATES = 3;
    private static final int MAX_UNKNOWN_NAMES = 2;

    private DamiClosedNotice() {}

    public static String text(List<String> titles, TripPeriod period) {
        return withTopic(titles) + " " + period.phrase() + TAIL;
    }

    /**
     * 하루 이상 여는 곳의 쉬는 날과, 쉬는 날을 모르는 곳을 알리는 문장들. 없으면 비어 있다.
     * 날짜마다 요일이 붙어 {@link TripPeriod#phrase()} 와 겹치지 않으므로, 여행 내내 쉰다고 알린 것으로 읽히지 않는다.
     */
    public static List<String> partlyClosed(List<PlaceDays> places) {
        Map<String, List<String>> byDates = places.stream().filter(place -> place.status() == Status.SOME_CLOSED)
                .collect(Collectors.groupingBy(place -> dates(place.closedOn()), LinkedHashMap::new,
                        Collectors.mapping(PlaceDays::title, Collectors.toList())));
        List<String> sentences = new ArrayList<>();
        byDates.forEach((dates, titles) -> sentences.add(withTopic(titles) + " " + dates + "에 쉬어요."));

        List<String> unknown = places.stream().filter(place -> place.status() == Status.UNKNOWN)
                .map(PlaceDays::title).toList();
        if (!unknown.isEmpty()) {
            int rest = unknown.size() - MAX_UNKNOWN_NAMES;
            String names = rest > 0 ? String.join(", ", unknown.subList(0, MAX_UNKNOWN_NAMES)) + " 외 " + rest + "곳은"
                    : withTopic(unknown);
            sentences.add(names + " 가기 전에 쉬는 날을 확인해 보세요.");
        }
        return sentences;
    }

    /** 요일만 적으면 명절이나 축제 기간 밖의 날이 매주 쉬는 것처럼 읽혀 날짜로 적는다. */
    public static String dates(List<LocalDate> dates) {
        String shown = dates.stream().limit(MAX_DATES)
                .map(date -> date.getMonthValue() + "월 " + date.getDayOfMonth() + "일("
                        + date.getDayOfWeek().getDisplayName(TextStyle.SHORT, Locale.KOREAN) + ")")
                .collect(Collectors.joining(", "));
        int rest = dates.size() - MAX_DATES;
        return rest > 0 ? shown + " 외 " + rest + "일" : shown;
    }

    /** 쉬는 곳을 바꾸거나 날짜를 옮길지 묻는 답인지. */
    public static boolean asksChange(String damiText) {
        return ASKS_CHANGE.matcher(damiText).find();
    }

    public static boolean told(String title, TripPeriod period, String damiText) {
        if (damiText == null) {
            return false;
        }
        // "1월 11일에"는 "11월 11일에"의 일부라 앞의 숫자를 막는다.
        String phrase = "(?<!\\d)" + Pattern.quote(period.phrase());
        Pattern name = Pattern.compile(
                "(?<![\\p{L}\\p{N}])" + Pattern.quote(title) + NAME_END.formatted(phrase));
        Pattern when = Pattern.compile(phrase);
        return damiText.lines()
                .flatMap(line -> sentences(line, period))
                .anyMatch(sentence -> CLOSED_WORD.matcher(sentence).find()
                        && when.matcher(sentence).find()
                        && name.matcher(sentence).find());
    }

    /** 서버가 만든 안내는 한 줄이라, 이름 속 문장 부호에서 잘리지 않게 통째로 본다. */
    private static Stream<String> sentences(String line, TripPeriod period) {
        return line.endsWith(period.phrase() + TAIL) ? Stream.of(line) : Arrays.stream(SENTENCE_END.split(line));
    }

    public static boolean toldInHistory(String title, TripPeriod period, List<DamiHistoryTurn> history) {
        return history.stream().anyMatch(turn -> told(title, period, turn.dami()));
    }

    /**
     * 그대로 두기로 한 뒤에 닫힌 곳이 새로 생겼거나, 다시 알리며 바꿀지 물었으면 다시 정해야 한다.
     * 모델이 쉰다고 덧붙이기만 한 답은 정한 것을 풀지 않는다.
     */
    public static boolean kept(List<String> closedTitles, TripPeriod period, List<DamiHistoryTurn> history) {
        if (closedTitles.isEmpty()) {
            return false;
        }
        int end = history.size();
        while (end > 0 && !saidKeep(history.get(end - 1))) {
            end--;
        }
        List<DamiHistoryTurn> untilKeep = history.subList(0, end);
        List<DamiHistoryTurn> askedAfterKeep = history.subList(end, history.size()).stream()
                .filter(turn -> turn.dami() != null && asksChange(turn.dami())).toList();
        return closedTitles.stream().allMatch(title -> toldInHistory(title, period, untilKeep))
                && closedTitles.stream().noneMatch(title -> toldInHistory(title, period, askedAfterKeep));
    }

    private static boolean saidKeep(DamiHistoryTurn turn) {
        return turn.dami() != null && turn.dami().contains(KEEP_TEXT);
    }

    private static String withTopic(List<String> titles) {
        return String.join(", ", titles) + topicParticle(titles.getLast());
    }

    private static String topicParticle(String word) {
        char last = word.charAt(word.length() - 1);
        if (last < '가' || last > '힣') {
            return "은(는)";
        }
        // 한글 음절은 받침 28가지가 차례로 놓여 있고 첫 번째가 받침 없음이다.
        return (last - '가') % 28 == 0 ? "는" : "은";
    }
}
