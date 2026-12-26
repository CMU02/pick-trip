package travel_agency.pick_trip.domain.dami.closed;

import java.util.Arrays;
import java.util.List;
import java.util.regex.Pattern;
import travel_agency.pick_trip.domain.dami.dto.request.DamiHistoryTurn;

/** 서버는 대화를 저장하지 않아, 휴무를 알렸는지와 그대로 두기로 했는지를 지난 답의 글자로만 안다. */
public final class DamiClosedNotice {

    public static final String KEEP_TEXT = "쉬는 곳은 그대로 둘게요.";
    public static final String KEEP_MESSAGE = "그대로 둘래";

    private static final Pattern SENTENCE_END = Pattern.compile("(?<=[요다까])[.!?]\\s*|\\n");

    // "부석사"가 "부석사 박물관"이나 "부석사가든"에 묻어 알린 것으로 잡히지 않게 이름 뒤를 본다.
    // 놓치면 같은 안내가 한 번 더 나갈 뿐이지만, 잘못 잡으면 휴무를 끝내 알리지 못해 좁게 받는다.
    private static final String NAME_END = "(?:"
            // 조사가 붙고 거기서 낱말이 끝난다.
            + "(?:은|는|이|가|도|만|와|과|랑|이랑|하고|을|를|의|에|에는|에도|에서|에서는|나|이나|까지|부터|처럼)(?![\\p{L}\\p{N}])"
            // 쉼표, 마침표처럼 이름이 이어질 수 없는 것이 온다.
            + "|(?!\\s*[\\p{L}\\p{N}(])"
            // 띄어 쓴 뒤에는 이름이 아닌 것이 분명한 말만 받는다. 기간 문구는 %s 자리에 넣는다.
            + "|(?=\\s+(?:%s|역시|또한|그리고|및|모두|이번|휴무|쉬)))";

    private DamiClosedNotice() {}

    public static String text(List<String> titles, TripPeriod period) {
        return String.join(", ", titles) + topicParticle(titles.getLast()) + " " + period.phrase()
                + " 쉬어요. 비슷한 곳으로 바꿀까요, 날짜를 옮길까요?";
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
        return Arrays.stream(SENTENCE_END.split(damiText))
                .anyMatch(sentence -> (sentence.contains("쉬") || sentence.contains("휴무"))
                        && when.matcher(sentence).find()
                        && name.matcher(sentence).find());
    }

    public static boolean toldInHistory(String title, TripPeriod period, List<DamiHistoryTurn> history) {
        return history.stream().anyMatch(turn -> told(title, period, turn.dami()));
    }

    /** 그대로 두기로 한 뒤에 닫힌 곳을 다시 알렸거나 새로 생겼으면 다시 물어야 한다. */
    public static boolean kept(List<String> closedTitles, TripPeriod period, List<DamiHistoryTurn> history) {
        if (closedTitles.isEmpty()) {
            return false;
        }
        int end = history.size();
        while (end > 0 && !saidKeep(history.get(end - 1))) {
            end--;
        }
        List<DamiHistoryTurn> untilKeep = history.subList(0, end);
        List<DamiHistoryTurn> afterKeep = history.subList(end, history.size());
        return closedTitles.stream().allMatch(title -> toldInHistory(title, period, untilKeep))
                && closedTitles.stream().noneMatch(title -> toldInHistory(title, period, afterKeep));
    }

    private static boolean saidKeep(DamiHistoryTurn turn) {
        return turn.dami() != null && turn.dami().contains(KEEP_TEXT);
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
