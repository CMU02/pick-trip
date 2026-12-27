package travel_agency.pick_trip.domain.dami.service;

import java.util.Collection;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.springframework.util.StringUtils;
import travel_agency.pick_trip.domain.dami.closed.DamiClosedNotice;
import travel_agency.pick_trip.domain.dami.dto.response.DamiPlace;
import travel_agency.pick_trip.domain.dami.dto.response.DamiStep;

/** 단계에 맞춰 이번 답의 말과 제안 칩을 고른다. */
final class DamiTurnWords {

    static final String SWAP_FAILED_TEXT = "그곳은 지금 담을 수 없어요. 다른 곳을 찾아볼까요?";

    static final String MORE_PLACES = "다른 곳도 볼래";
    static final String SWAP_CLOSED = "비슷한 곳으로 바꿔 줘";
    private static final int MAX_SUGGESTIONS = 3;

    /** 정해진 칩과 뜻이 같은 말. 장소 이름이나 다른 조건이 끼면 맞지 않아 남는다. */
    private static final Pattern SAME_AS_FIXED = Pattern.compile("(?:(?:응|네),? )?(?:"
            + "(?:이대로|이걸로|이 중에서|이 [한두세네몇] 곳으로|담은 곳으로) "
            + "(?:(?:모두|다|전부|골라서?|[한두세네몇] 곳만?) )?(?:정할|담을|할)(?:게|래)"
            + "|(?:다른 (?:곳|데|장소)[도을를]? )?(?:더 )?(?:(?:보여|찾아|추천해) ?(?:줘|주세요)|(?:알아|찾아)?볼(?:래|게))"
            + ")요?[.!?]*");
    /** 문장 앞에 붙는 "1. ", "- 2. ", "**1.** " 같은 번호. 글 전체를 훑지 않게 보는 자리에 고정한다(^). */
    private static final Pattern NUMBERING = Pattern.compile(
            "^(?:[-*•]\\s++)?[^\\p{L}\\p{N}\\s]*+\\d{1,2}\\.[^\\p{L}\\p{N}\\s]*+\\s++");
    /** 문장이 끝날 수 있는 자리. 문장 부호에 붙은 닫는 괄호와 이모지까지 잡는다. */
    private static final Pattern BREAK = Pattern.compile("\\n|[.!?][^\\p{L}\\p{N}\\s]*+");
    private static final Pattern NOT_BLANK = Pattern.compile("\\S");
    private static final Pattern LETTER_OR_DIGIT = Pattern.compile("[\\p{L}\\p{N}]");

    private DamiTurnWords() {}

    /** @param replaced 모델의 말을 서버 문장으로 바꿨다. 모델의 분위기도 더는 맞지 않는다 */
    record Text(String value, boolean replaced) {}

    /**
     * @param tripChanged 이번 턴에 날짜나 바구니가 바뀌었다. 모델은 바뀐 뒤의 휴무를 모르고 말했다
     * @param partlyClosed 이번 턴에 기간이 바뀌었거나 새로 담아 알릴, 일부만 쉬거나 확인이 필요한 곳의 문장
     * @param placeNames  모델의 말에 나올 만한 장소 이름
     */
    static Text text(String modelText, DamiStep step, DamiClosure closure, boolean swapFailed, boolean tripChanged,
                     List<String> partlyClosed, Collection<String> placeNames) {
        if (swapFailed) {
            return new Text(SWAP_FAILED_TEXT, true);
        }
        if (step == DamiStep.CLOSED) {
            if (!untoldIn(modelText, closure).isEmpty()) {
                // 그대로 둔다는 말과 안내가 한 답에 남으면 다음 턴에 그대로 두기로 한 것으로 읽힌다.
                if (tripChanged || modelText.contains(DamiClosedNotice.KEEP_TEXT)) {
                    // 모델이 이번에 알린 곳도 그 말과 함께 사라지므로 다시 넣는다.
                    return new Text(DamiClosedNotice.text(closure.untold(), closure.period()), true);
                }
                // 안내가 질문으로 끝나므로 모델의 질문까지 남으면 한 답에 질문이 둘이 된다.
                String answer = split(modelText, placeNames).answer();
                // 모델이 질문 문장 안에서 알린 곳은 그 문장과 함께 사라지므로 남은 말을 보고 고른다.
                List<String> untold = untoldIn(answer, closure);
                // 가운데 질문이 빠지며 앞뒤 문장이 붙어 모두 알린 것처럼 읽힐 수 있다.
                String notice = DamiClosedNotice.text(untold.isEmpty() ? untoldIn(modelText, closure) : untold,
                        closure.period());
                return answer.isEmpty() ? new Text(notice, true) : new Text(answer + "\n" + notice, false);
            }
        }
        Text text = keepText(modelText, step, closure);
        // 여행 내내 쉬는 곳을 정하는 동안에는 그것만 묻고, 나머지는 그 단계가 끝난 뒤 모델이 말한다.
        return step == DamiStep.CLOSED ? text : withPartlyClosed(text, partlyClosed, placeNames);
    }

    /** 질문이 답의 끝에 하나만 남도록 모델의 마지막 질문 앞에 넣는다. */
    private static Text withPartlyClosed(Text text, List<String> partlyClosed, Collection<String> placeNames) {
        String notice = partlyClosed.stream().filter(sentence -> !text.value().contains(sentence))
                .collect(Collectors.joining(" "));
        if (notice.isEmpty()) {
            return text;
        }
        Split split = split(text.value(), placeNames);
        return new Text(Stream.of(split.answer(), notice, split.question()).filter(part -> !part.isEmpty())
                .collect(Collectors.joining("\n")), text.replaced());
    }

    /** 알려야 하는 곳 가운데 이 말이 알리지 않은 곳. */
    private static List<String> untoldIn(String text, DamiClosure closure) {
        return closure.untold().stream().filter(title -> !DamiClosedNotice.told(title, closure.period(), text)).toList();
    }

    /**
     * @param answer   질문을 모두 뺀 말. 없으면 비어 있다
     * @param question 마지막 질문. 없으면 비어 있다
     */
    private record Split(String answer, String question) {}

    private static Split split(String text, Collection<String> placeNames) {
        // 이름 속 문장 부호에서 끊지 않게, 이름을 같은 길이의 글자로 가린 글에서 문장을 나눈다.
        String masked = text;
        for (String name : placeNames.stream().filter(StringUtils::hasText)
                .sorted(Comparator.comparingInt(String::length).reversed()).toList()) {
            masked = masked.replace(name, "가".repeat(name.length()));
        }
        StringBuilder answer = new StringBuilder();
        String question = "";
        int start = 0;
        while (start < masked.length() && masked.charAt(start) == '\n') {
            start++;
        }
        while (start < masked.length()) {
            int end = sentenceEnd(masked, start);
            String sentence = masked.substring(start, end);
            if (isQuestion(sentence)) {
                question = text.substring(start, end).strip();
            } else if (LETTER_OR_DIGIT.matcher(sentence).find()) {
                answer.append(text, start, end);
            }
            start = end;
        }
        return new Split(answer.toString().strip(), question);
    }

    /**
     * start 에서 시작하는 문장과 그 뒤 공백이 끝나는 자리. 문장 부호 뒤가 비었을 때만 끊어 "1.5km" 같은 말을 자르지 않고,
     * 앞에 붙은 번호는 이 문장에 넣는다.
     */
    private static int sentenceEnd(String text, int start) {
        int length = text.length();
        int from = start;
        Matcher numbering = NUMBERING.matcher(text);
        // 뒤에 아무 말도 없는 번호는 그 자체를 문장으로 본다.
        while (numbering.region(from, length).lookingAt() && numbering.end() < length) {
            from = numbering.end();
        }
        Matcher mark = BREAK.matcher(text);
        boolean found = mark.find(from + 1);
        while (found && mark.group().charAt(0) != '\n' && !blankAt(text, mark.end())) {
            found = mark.find();
        }
        Matcher next = NOT_BLANK.matcher(text);
        return found && next.find(mark.end()) ? next.start() : length;
    }

    private static boolean blankAt(String text, int index) {
        return index == text.length() || Character.isWhitespace(text.charAt(index));
    }

    /** 물음표 뒤에는 느낌표, 괄호, 이모지, 굵은 글씨 표시만 있을 수 있다. */
    private static boolean isQuestion(String sentence) {
        int mark = sentence.lastIndexOf('?');
        return mark >= 0 && !LETTER_OR_DIGIT.matcher(sentence).find(mark);
    }

    /** 다음 턴은 이 문장이 있는지로 그대로 두기로 했는지 알기 때문에, 그렇게 정한 답에만 남긴다. */
    private static Text keepText(String modelText, DamiStep step, DamiClosure closure) {
        // 날짜를 바꾸려는 답이면 아직 그대로 두기로 한 것이 아니다.
        boolean keepNow = closure.keptNow() && step != DamiStep.DATE;
        if (!keepNow && (closure.kept() || !modelText.contains(DamiClosedNotice.KEEP_TEXT))) {
            return new Text(modelText, false);
        }
        String rest = modelText.replace(DamiClosedNotice.KEEP_TEXT + " ", "")
                .replace(DamiClosedNotice.KEEP_TEXT, "").strip();
        if (keepNow) {
            return new Text(rest.isEmpty() ? DamiClosedNotice.KEEP_TEXT : DamiClosedNotice.KEEP_TEXT + " " + rest, false);
        }
        if (!rest.isEmpty()) {
            return new Text(rest, false);
        }
        // 그 문장뿐이던 답이다. 쉬는 곳이 있으면 다시 묻고, 없으면 말을 비울 수 없어 그대로 둔다.
        return closure.titles().isEmpty() ? new Text(modelText, false)
                : new Text(DamiClosedNotice.text(closure.titles(), closure.period()), true);
    }

    /**
     * 담은 곳과 이번에 추천한 곳으로 장소를 정할 수 있는지.
     * 여러 지역이 섞였거나 바구니와 지역이 다르면 함께 담을 수 없어 추천한 곳을 세지 않는다.
     */
    static boolean canDecide(Set<String> basketIds, List<DamiPlace> places, String region) {
        Set<String> regions = places.stream().map(p -> p.content().region()).collect(Collectors.toSet());
        Set<String> ids = new HashSet<>(basketIds);
        if (regions.size() == 1 && (basketIds.isEmpty() || regions.contains(region))) {
            places.forEach(p -> ids.add(p.content().contentId()));
        }
        return ids.size() >= DamiReadiness.MIN_PLACES;
    }

    /**
     * @param canDecide 장소 단계에서 장소를 정할 수 있다
     * @param hasPlaces 이번 답에 추천한 곳이 있다
     * @param hasSwap   휴무 단계에서 바꿀 곳을 추천했다
     */
    static List<String> suggestions(List<String> modelSuggestions, DamiStep step, boolean canDecide, boolean hasPlaces,
                                    boolean hasSwap) {
        if (step == DamiStep.CLOSED) {
            List<String> chips = List.of(DamiStepResolver.DATE_CHANGE_MESSAGE, DamiClosedNotice.KEEP_MESSAGE);
            return hasSwap ? chips : Stream.concat(Stream.of(SWAP_CLOSED), chips.stream()).toList();
        }
        Stream<String> own = modelSuggestions == null ? Stream.of()
                : modelSuggestions.stream().filter(StringUtils::hasText).map(String::strip).distinct();
        if (step != DamiStep.PLACES || !canDecide && !hasPlaces) {
            return own.limit(MAX_SUGGESTIONS).toList();
        }
        Stream<String> fixed = canDecide ? Stream.of(DamiStepResolver.DECIDE_MESSAGE, MORE_PLACES) : Stream.of(MORE_PLACES);
        return Stream.concat(fixed, own.filter(s -> !SAME_AS_FIXED.matcher(s).matches())).limit(MAX_SUGGESTIONS).toList();
    }
}
