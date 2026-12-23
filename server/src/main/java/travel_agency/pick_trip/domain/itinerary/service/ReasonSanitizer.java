package travel_agency.pick_trip.domain.itinerary.service;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import travel_agency.pick_trip.domain.basket.entity.Priority;
import travel_agency.pick_trip.domain.basket.entity.TravelCondition;

/**
 * AI 가 생성한 이유(reason) 문구에서 사용자가 이해할 수 없는 내부 값과, 실제 일정과 어긋나는 배치 표현을 걷어낸다.
 * 시스템 프롬프트로 금지를 지시하지만 강제가 아니므로 서버에서 방어한다
 * ({@code filterToBasketContents} 와 동일한 방침).
 *
 * <p>제거·치환 대상:
 * <ul>
 *   <li>{@code contentId=773075} / {@code (contentId=773075)} 표기</li>
 *   <li>괄호 안 순수 숫자 4자리 이상 (TourAPI contentId 는 6~7자리)</li>
 *   <li>동행·우선순위 enum 코드({@code LESS_WALKING}, {@code less walking} 등) → 한국어 라벨</li>
 * </ul>
 */
final class ReasonSanitizer {

    /** 저장하는 컬럼(ItineraryItem.reason)과 저장 요청(SaveItineraryRequest)의 길이 제한. */
    private static final int MAX_LENGTH = 500;

    /** {@code contentId=773075} / {@code contentId : 773075} / {@code 콘텐츠 ID 773075} (괄호 유무 무관, 앞 공백까지 함께 제거) */
    private static final Pattern CONTENT_ID_TOKEN = Pattern.compile(
            "(?<!\\s)\\s*+(?:[(（]\\s*+)?(?:contentId|콘텐츠\\s*+ID)\\s*+(?:[=:]\\s*+)?\\d++(?:\\s*+[)）])?",
            Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);

    /** 괄호 안 순수 숫자 4자리 이상 (앞 공백까지 함께 제거). 공백 중간에서는 찾기를 시작하지 않아 긴 공백에도 느려지지 않는다. */
    private static final Pattern PARENTHESIZED_LONG_NUMBER =
            Pattern.compile("(?<!\\s)\\s*+[(（]\\s*+\\d{4,}+\\s*+[)）]");

    /** enum 코드 패턴 → 한국어 라벨 */
    private static final Map<Pattern, String> ENUM_TOKENS = buildEnumTokenMap();

    private static final Pattern SENTENCE_BOUNDARY = Pattern.compile("(?<=[.!?。])\\s+");

    /**
     * 일차·시간대·순서를 단정하는 표현. "저녁에 노을이 아름다워 일정에 넣었습니다" 처럼 장소를 말하는 문장은 남도록
     * 시간대·순서 바로 가까이에 배치 동사가 올 때만 본다.
     */
    private static final Pattern PLACEMENT_CLAIM = Pattern.compile(String.join("|",
            "\\d+\\s*일\\s*차",
            "(?:첫|첫째|둘째|셋째|넷째|마지막)\\s*날",
            "같은\\s*날",
            "먼저\\s*배치",
            "(?:아침|오전|점심|낮|오후|저녁|밤|\\d{1,2}\\s*시(?:\\s*\\d{1,2}\\s*분)?|\\d{1,2}:\\d{2})"
                    + "(?:\\s*(?:시간대?|운영\\s*시간|일정|코스|때))?(?:에|으로|로)\\s*(?:\\S+\\s+){0,2}?"
                    + "(?:배치|배정|편성|방문합|방문하도록|넣었|잡았)",
            "(?:(?:첫|두|세|네|다섯|\\d+)\\s*번째(?:\\s*(?:일정|순서|코스|방문지))?"
                    + "|(?:첫|마지막)\\s*(?:일정|순서|코스|방문지))(?:에|으로|로)\\s*(?:\\S+\\s+)??"
                    + "(?:배치|배정|방문|넣|잡)"));

    private ReasonSanitizer() {
    }

    static String sanitize(String reason) {
        if (reason == null || reason.isBlank()) {
            return reason;
        }
        String result = CONTENT_ID_TOKEN.matcher(reason).replaceAll("");
        result = PARENTHESIZED_LONG_NUMBER.matcher(result).replaceAll("");
        for (Map.Entry<Pattern, String> entry : ENUM_TOKENS.entrySet()) {
            result = entry.getKey().matcher(result)
                    .replaceAll(Matcher.quoteReplacement(entry.getValue()));
        }
        return tidy(result);
    }

    /** AI 응답에는 길이 제한이 없어, 저장할 때 거절되지 않도록 미리 자른다. */
    static String truncate(String reason) {
        if (reason == null || reason.length() <= MAX_LENGTH) {
            return reason;
        }
        // 이모지처럼 char 두 개로 된 글자를 반으로 자르지 않는다.
        int end = Character.isHighSurrogate(reason.charAt(MAX_LENGTH - 1)) ? MAX_LENGTH - 1 : MAX_LENGTH;
        return reason.substring(0, end);
    }

    /**
     * 서버가 일차와 순서를 다시 정하므로 AI 가 적은 배치는 맞을 수 없어, 그런 문장을 뺀다.
     * AI 생성 경로 전용이다. 저장·수정 경로에서 쓰면 이미 저장된 설명이 지워진다.
     */
    static String stripPlacement(String reason) {
        if (reason == null || !PLACEMENT_CLAIM.matcher(reason).find()) {
            return reason;
        }
        return SENTENCE_BOUNDARY.splitAsStream(reason)
                .filter(sentence -> !PLACEMENT_CLAIM.matcher(sentence).find())
                .collect(Collectors.joining(" "));
    }

    private static Map<Pattern, String> buildEnumTokenMap() {
        Map<Pattern, String> map = new LinkedHashMap<>();
        for (TravelCondition condition : TravelCondition.values()) {
            map.put(tokenPattern(condition.name()), condition.getLabel());
        }
        for (Priority priority : Priority.values()) {
            map.put(tokenPattern(priority.name()), priority.getLabel());
        }
        return map;
    }

    /**
     * enum name({@code LESS_WALKING})과 그 공백·하이픈 변형({@code less walking}, {@code less-walking})을
     * 단어 경계에서 대소문자 무시로 매칭한다.
     */
    private static Pattern tokenPattern(String enumName) {
        String core = enumName.replace("_", "[ _-]");
        return Pattern.compile(
                "(?<![\\p{L}\\p{N}])" + core + "(?![\\p{L}\\p{N}])",
                Pattern.CASE_INSENSITIVE);
    }

    private static String tidy(String text) {
        // 빈 괄호를 지운 자리에도 공백이 이어지므로 그 뒤에 줄인다. 이후 공백은 한 칸뿐이다.
        String result = text.replaceAll("\\(\\s*\\)", "");
        result = result.replaceAll("\\s{2,}", " ");
        result = result.replaceAll("\\s([,.)\\]}])", "$1");
        result = result.replaceAll("([(\\[{])\\s+", "$1");
        return result.strip();
    }
}
