package travel_agency.pick_trip.domain.itinerary.scheduling;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.Month;
import java.time.MonthDay;
import java.time.temporal.TemporalAdjusters;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.MatchResult;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * TourAPI 의 {@code usetime} / {@code restdate} 자유 서술 문자열을 best-effort 로 파싱한다.
 * 원문 형식이 지자체마다 제각각이라 완전 파싱은 목표가 아니며,
 * 파싱 실패가 일정 생성 전체를 막지 않도록 어떤 입력에도 예외를 던지지 않고 unknown 을 돌려준다.
 */
public final class OperatingHoursParser {

    private static final Pattern HTML_TAG = Pattern.compile("<[^>]*>");

    private static final Pattern SPACES = Pattern.compile("\\s+");

    /**
     * 범위를 잇는 물결·붙임표. 지자체 원문이 제각각이라 실데이터에서 확인된 변형을 모두 받는다.
     * U+223C(∼ 수학 기호)는 예천온천 usetime 처럼 실제로 쓰이는데 흔히 빠뜨린다.
     */
    private static final String DASH = "[~\\-‐‑‒–—―－～∼〜]";

    /**
     * "09:00~18:00", "9:00 - 18:00", "09시~18시" 계열을 한 번에 잡는다.
     * 시·분 구분자 없이 "9~18" 처럼 쓰인 경우는 가격·인원수와 구별할 수 없어 일부러 매칭하지 않는다.
     */
    private static final Pattern TIME_RANGE = Pattern.compile(
            "(\\d{1,2})\\s*(?::\\s*(\\d{1,2})|시)\\s*" + DASH
                    + "\\s*(\\d{1,2})\\s*(?::\\s*(\\d{1,2})|시)");

    /** 시각 제약이 없음을 명시한 표현. 인식은 성공한 것이므로 parsed 는 true 가 된다. */
    private static final Pattern ALWAYS_OPEN = Pattern.compile("상시개방|상시\\s*운영|24\\s*시간|연중\\s*무휴|제한\\s*없음");

    /** 휴무일이 없음을 명시한 표현. */
    private static final Pattern NO_REST = Pattern.compile("연중\\s*무휴|휴무\\s*없음|휴무일\\s*없음|쉬는\\s*날\\s*없음|^\\s*(없음|-|없슴)\\s*$");

    /**
     * "매월 첫째주 월요일", "매달 2, 4주째 일요일", "격주 화요일" 같은 월간·격주 규칙.
     * 매주 단위로 환원할 수 없어 휴무 요일로 확정하면 오히려 잘못된 일정이 나오므로 통째로 포기한다.
     * 서수를 하나씩 나열하면 반드시 빠뜨린다("다섯번째"를 놓쳐 매주 일요일 휴무로 확정한 적이 있다).
     */
    private static final Pattern NON_WEEKLY_RULE = Pattern.compile(
            "매월|매달|격주|홀수|짝수|마지막"
                    // 첫째 / 첫번째 / 다섯번째 … 한글 서수를 접미사 형태와 무관하게 잡는다.
                    + "|(?:첫|둘|두|셋|세|넷|네|다섯|여섯|일곱)\\s*+(?:번\\s*+)?째"
                    // "2, 4주째", "둘째 주", "3번째" 같은 숫자 서수.
                    + "|(?<!\\d)\\d++\\s*+(?:주\\s*+째|번\\s*+째|째\\s*+주)");

    private static final Pattern DAY_WITH_SUFFIX = Pattern.compile("([월화수목금토일])요일");

    /**
     * 괄호 안은 "(월요일이 공휴일인 경우 그 다음 화요일 휴관)" 처럼 예외 조항이라
     * 매주 확정 휴무가 아니다. 그대로 읽으면 영업일인 화요일까지 휴무로 잡힌다.
     */
    private static final Pattern PARENTHESES = Pattern.compile("\\([^)]*\\)");

    /** 휴무 절과 영업 절을 가르는 구분자. */
    private static final Pattern CLAUSE_DELIMITER = Pattern.compile("[,;/*·\\n]|단\\s|except",
            Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);

    private static final Pattern CLOSE_KEYWORD = Pattern.compile("휴무|휴관|휴장|휴점|휴업|쉬는\\s*날|정기\\s*휴|미\\s*운영|폐관");

    /** "화요일~일요일 정상 운영" 처럼 **영업일**을 나열한 절. 여기 있는 요일은 휴무가 아니다. */
    private static final Pattern OPEN_KEYWORD = Pattern.compile("정상|운영|영업|개관|개장|오픈|관람\\s*가능");

    /**
     * "화요일~일요일" 같은 요일 범위. 영업 키워드와 함께 쓰이면 영업일 나열이고,
     * restDate 문맥에서 영업 키워드 없이 쓰이면 휴무 범위다("매주 화요일~수요일").
     */
    private static final Pattern DAY_RANGE = Pattern.compile(
            "([월화수목금토일])(?:요일)?\\s*" + DASH + "\\s*([월화수목금토일])(?:요일)?");

    /** 휴게시간·매표시간이 운영시간보다 앞에 적힌 경우 그것을 개장~폐장으로 오인하지 않도록 거른다. */
    private static final Pattern BREAK_HINT = Pattern.compile(
            "휴게|브레이크|점심|중식|석식|식사|준비\\s*시간|매표|발권|접수|입장\\s*마감");

    /** "매주 월", "매주 월/화" 처럼 '요일' 접미사가 생략된 나열. '매일'·'매월'의 월/일과 섞이지 않도록 '매주' 뒤에서만 읽는다. */
    private static final Pattern WEEKLY_SHORT = Pattern.compile("매주\\s*+([월화수목금토일][월화수목금토일\\s,·/및~와과]*+)");

    /** "3~8월" 처럼 날짜 없이 달만 적은 표기. */
    private static final Pattern MONTH_ONLY = Pattern.compile("(\\d{1,2})\\s*월(?!\\s*\\d{1,2}\\s*일)");

    /**
     * "3~8월 매주 화요일" 처럼 달 뒤에 적힌 요일. 요일 휴무를 달과 묶어 담을 곳이 없어 포기한다.
     * "3~8월 매주 화요일, 수요일" 의 뒤쪽 요일까지 버리도록 쉼표에서는 끊지 않는다.
     */
    private static final Pattern SEASONAL_WEEKDAYS = Pattern.compile(MONTH_ONLY.pattern() + "[^/;※*\\n]*");

    /** 괄호 안에 있으면 달이 요일을 제한하는 것이 아니라 따로 휴무를 말하는 것으로 본다. */
    private static final Pattern OWN_CLOSING = Pattern.compile("요일|휴관|휴무(?!\\s*없)|휴장");

    /** 달로 제한한 요일을 버릴 때 거슬러 올라가는 끝. */
    private static final String LIMITED_CLAUSE_STARTS = "/;※*\n()";

    // 아래 조각은 줄바꿈이 남은 원문에도 쓰여 공백 자리에 줄바꿈도 받는다. 공백은 parse 에서 하나로 줄어 있다.

    /** "월요일", "토·일요일", "월요일~금요일" 처럼 이어 적은 요일. "1월 1일," 의 일은 요일이 아니다. */
    private static final String DAY_LIST = "(?:(?:[월화수목금토일]요일|(?<![\\d가-힣])[월화수목금토일])\\s?"
            + "(?:[,·ㆍ・‧•∙⋅]|및|과|와|" + DASH + ")\\s?){0,6}[월화수목금토일]요일";

    private static final String EXCLUDED_DAYS = "(" + DAY_LIST + ")만?[을를은는]?\\s?제외(?:한|하고)?";

    private static final String OVERLAPPING = "겹(?:치면|(?:치는|칠|친)\\s?(?:경우|때|시)(?:에는|에|은|는)?)";

    /** "일요일과 공휴일이 겹치는 경우". 1, 2: 겹치는 요일 */
    private static final String HOLIDAY_OVERLAP = "(?:(" + DAY_LIST + ")[과와이]\\s?(?:법정\\s?)?공휴일[이과]?\\s?"
            + "|(?:법정\\s?)?공휴일[이과]\\s?(" + DAY_LIST + ")[과와이]?\\s?)" + OVERLAPPING;

    /** 요일 없이 적은 "공휴일과 겹치는 경우". */
    private static final String OVERLAP_WITHOUT_DAY = "(?:법정\\s?)?공휴일[과와]\\s?" + OVERLAPPING;

    private static final String HOLIDAY_CONDITION = "(?:이면|[인일]\\s?(?:경우|때|시)(?:에는|에|는)?)";

    /**
     * 공휴일 조건 뒤에 "(개관,) 화요일 휴관" 처럼 이어진 요일. '매주' 가 붙은 요일은 조건과 상관없이 쉰다.
     * "정상개관" 으로 끝난 줄은 뜻이 끝난 것이라 다음 줄의 요일과 잇지 않는다.
     */
    private static final String DAYS_AFTER_CONDITION =
            ",?\\s?(?:(?:정상\\s?)?(?:개관|개장|운영|영업)(?:(?:하며|하고),?\\s?|,\\s?| )?)?"
                    + "(?:(?!매주)[^,/;※*\\n()]){0,12}?" + DAY_LIST + "[^,/;※*\\n()]*";

    /**
     * 요일이 적혀 있지만 매주 쉰다는 말이 아닌 구간. 공휴일에서 뺀 요일, 공휴일과 겹치는 요일,
     * "월요일이 공휴일이면 화요일 휴관" 처럼 공휴일일 때만 대신 쉬는 요일이다.
     */
    private static final Pattern HOLIDAY_ONLY_DAYS = Pattern.compile(
            // '제외' 로 끝난 줄은 다음 줄을 꾸미지 않으므로 '제외한' 일 때만 줄바꿈을 넘는다.
            EXCLUDED_DAYS + "(?:(?<=제외한)\\s)?[^,/;※*\\n()]{0,12}휴일"
                    + "|" + HOLIDAY_OVERLAP + "(?:" + DAYS_AFTER_CONDITION + "|,?\\s?휴[무관장])?"
                    + "|(?:" + OVERLAP_WITHOUT_DAY
                    + "|(?:[월화수목금토일]요일이\\s?)?(?:법정\\s?)?공?휴일" + HOLIDAY_CONDITION + ")" + DAYS_AFTER_CONDITION);

    /** "월요일~금요일 휴무, 수요일 제외" 처럼 휴무에서 뺀 요일. */
    private static final Pattern DAYS_EXCLUDED_FROM_CLOSING = Pattern.compile(EXCLUDED_DAYS);

    // --- 날짜 휴무 ---

    /**
     * 날짜 휴무의 절 구분자. CLAUSE_DELIMITER 는 "설·추석", "설날, 추석 당일" 까지 쪼개므로 쓸 수 없다.
     * 괄호 안은 바깥 절에 딸린 말이라 끊지 않고({@link #splitDateClauses}), 숫자·요일이 뒤따르는 붙임표는 범위라 끊지 않는다.
     */
    private static final Pattern DATE_CLAUSE_DELIMITER = Pattern.compile(
            "[/;※*\\n]|(?<![가-힣])단\\s*,|-(?!\\s*(?:\\d|[월화수목금토일]요일))");

    private static final Pattern MONTH_DAY = Pattern.compile("(\\d{1,2})\\s*월\\s*(\\d{1,2})\\s*일(?:\\s*당일)?");

    private static final Pattern DATE_SPAN = Pattern.compile("일\\s*" + DASH + "\\s*\\d");

    private static final Pattern MONTH_RANGE = Pattern.compile(
            "(\\d{1,2})(?: ?월)? ?" + DASH + " ?(\\d{1,2}) ?월(?! ?\\d)");

    /** '석' 은 석가탄신일·석식과 섞이므로 "설·석" 처럼 설과 붙은 형태만 추석으로 읽는다. */
    private static final String LUNAR_NAME = "(?:설날|(?<![가-힣])설(?!비)|구정|추석|명절|(?<=설날?\\s?[·,]\\s?)석)";

    private static final String LUNAR_DAY = "(?:당일|전날|전일|익일|다음\\s*날)";

    /**
     * "설·추석 당일 및 익일" 처럼 이름 목록 뒤에 붙은 날짜 표현은 앞의 이름 모두에 걸린다.
     * "연휴 다음날" 은 연휴에 하루를 더한 것인지 연휴가 끝난 날인지 갈리므로 연휴 뒤에는 아무것도 잇지 않는다.
     */
    private static final Pattern LUNAR_CLOSING = Pattern.compile(
            "(" + LUNAR_NAME + "(?: ?(?:[,·]|및|과|와)? ?" + LUNAR_NAME + "){0,3})"
                    + "(?: ?(연휴|" + LUNAR_DAY + "(?: ?(?:[,·]|및|과|와) ?" + LUNAR_DAY + "){0,2}))?");

    /** 읽지 못한 절이 명절을 건드리는지 본다. "공휴일인 경우 당일 개관" 의 당일은 명절 당일이 아니다. */
    private static final Pattern LUNAR_MENTION = Pattern.compile(LUNAR_NAME + "|연휴|^(?!.*공휴일).*당일");

    /** 문의 안내나 "(단, 월요일이 공휴일인 경우 …)" 처럼 요일 휴무에만 걸리는 괄호. */
    private static final Pattern CONTACT_NOTE = Pattern.compile(
            "^(?!.*(?:정상|운영|영업|개관|개장|무휴|없음|여부|오전|오후)).*(?:문의|참고|참조)");

    private static final Pattern HARMLESS_NOTE = Pattern.compile("요일이|" + CONTACT_NOTE.pattern());

    /** 어느 날짜의 예외인지 밝힌 괄호. "(당일 정상운영)" 은 어느 날인지 몰라 여기에 들지 않는다. */
    private static final Pattern EXPLICIT_DATE = Pattern.compile(LUNAR_NAME + "|" + MONTH_DAY.pattern());

    private static final Pattern CLOSED_WORD = Pattern.compile(
            "(?:정기\\s*)?(?:휴무|휴관|휴장|휴점|휴업|폐관|미\\s*운영|쉬는\\s*날)(?:일|입니다|합니다)?");

    private static final Pattern YEAR_ROUND = Pattern.compile("연중\\s*무휴");

    private static final Pattern LEADING_YEAR_ROUND = Pattern.compile("^\\s*연중\\s*무휴");

    /** "설·추석 당일 제외 연중무휴", "연중무휴 (설·추석 당일 제외)" 의 끝부분. 이때만 제외된 날이 휴무다. */
    private static final Pattern EXCLUDED_FROM_YEAR_ROUND = Pattern.compile(
            "(?:[을를은는] ?)?제외 ?(?:하고|한)?[ ,]*(?:연중 ?무휴)?$");

    /**
     * "5월 5일, 6월 6일 제외", "5월 5일 정상운영" 처럼 뺄 날짜만 적은 예외에서 날짜를 지우고 남는 말.
     * "5월 5일 제외 정상운영" 은 그날만 쉰다는 반대 뜻이라 둘을 함께 받지 않는다.
     */
    private static final String EXCEPTION_JOINT = "(?:에는|에|은|는|및|과|와|단|[\\s,·.:()])*+";
    private static final Pattern DATE_EXCEPTION = Pattern.compile(
            EXCEPTION_JOINT + "(?:제외|(?:정상\\s*)?(?:운영|영업|개관|개장))" + EXCEPTION_JOINT);

    private static final Pattern MENTIONS_CLOSING_DAY = Pattern.compile("제외|공휴일|주말|요일");

    /**
     * 날짜 휴무와 한 절에 적혀도 그 뜻을 바꾸지 않는 말. 여기와 요일 나열({@link #dayListEnd})에 없는 말이 남으면
     * 그 절은 읽지 않는다. 묶음 반복은 나열이 길면 스택이 넘치므로 되짚지 않는 소유형으로만 쓴다.
     */
    private static final Pattern DATE_FILLER = Pattern.compile(
            "매주(?:\\s*[월화수목금토일](?![가-힣])[,·]?)*+|주말"
                    + "|" + NON_WEEKLY_RULE.pattern()
                    + "|(?:기타\\s*)?(?:법정|임시)?\\s*공휴일"
                    + "|매년|기간|에는|에|은|는|및|과|와|주|단|[\\s,·.:()]");

    /** "월," "화요일~" 처럼 요일 나열에서 다음 요일로 이어지는 마디. */
    private static final Pattern DAY_LINK = Pattern.compile(
            "[월화수목금토일](?:요일)?\\s*(?:[,·]|" + DASH + ")\\s*");

    private static final Pattern FULL_DAY = Pattern.compile("[월화수목금토일]요일");

    /** 임시공휴일·대체공휴일만 쉰다는 말은 공휴일마다 쉰다는 뜻이 아니다. */
    private static final Pattern PUBLIC_HOLIDAY = Pattern.compile("(?<!임시 ?|대체 ?)공휴일");

    /** 관공서가 쉬는 토·일요일까지 말하는지는 갈리므로 확실한 공휴일로만 읽는다. */
    private static final Pattern OFFICE_HOLIDAY = Pattern.compile("관공서(?:의)?\\s*(?:법정\\s*)?공?휴일");

    /** "일요일을 제외한 공휴일". 임시공휴일처럼 일부 공휴일만 말하는 표기는 받지 않는다. */
    private static final Pattern HOLIDAY_EXCEPT_DAYS = Pattern.compile(EXCLUDED_DAYS + " ?(?:법정 ?)?공휴일");

    private static final Pattern CLOSED_ON_OVERLAP = Pattern.compile(
            HOLIDAY_OVERLAP + ",? ?" + CLOSED_WORD.pattern());

    /** 요일로 적은 대체 휴무는 "화요일 정상운영" 과 갈리도록 휴무라고 적혀 있을 때만 읽는다. */
    private static final String NEXT_CLOSING =
            "(?:(?:그 ?|공휴일 ?)?(?:(다음 ?날|익일)|다음(?:의)? ?(?:첫 ?(?:번째)? ?)?평일)(?:에)? ?(?:대체 ?)?(?:"
                    + CLOSED_WORD.pattern() + ")?"
                    + "|(?:그 ?)?(?:(?:(다음 ?날|익일)(?:인)?|다음) ?)?([월화수목금토일])요일(?:에)? ?(?:대체 ?)?" + CLOSED_WORD.pattern() + ")";

    /**
     * "월요일이 공휴일인 경우 (정상 개관하며,) 다음날 휴관". 1: 요일, 2: 대신 쉬는 날이 있는지, 3: 그날이 평일이 아닌 다음날인지,
     * 4: 그날을 다음날이라고도 밝혔는지, 5: 요일로 적힌 대신 쉬는 날. 쉬는 요일이 '휴일' 이라는 말은 공휴일이라는 뜻이다.
     * 조건 뒤에 모르는 말이 이어지면 뜻이 달라질 수 있어 절 끝까지 풀릴 때만 읽는다.
     */
    private static final Pattern HOLIDAY_SHIFT = Pattern.compile(
            "(?:^|[(,/;※*]) ?(?:단 ?,? ?)?(?:(?:([월화수목금토일])요일이 ?|휴[무관장]일이 ?)(?:(?:법정 ?)?공)?휴일|(?:법정 ?)?공휴일)"
                    + HOLIDAY_CONDITION + ",? ?"
                    + "(?=정상|그|공휴일|다음|익일|[월화수목금토일]요일)(?:정상 ?(?:개관|개장|운영|영업)(?:하며|하고)?)?,? ?(" + NEXT_CLOSING + ")? ?(?=[)/;※*]|$)");

    private static final Pattern DAYS_OVERLAPPING_HOLIDAY = Pattern.compile(HOLIDAY_OVERLAP);

    private static final Pattern OVERLAPPING_HOLIDAY = Pattern.compile(OVERLAP_WITHOUT_DAY);

    private static final Pattern SEASON_FILLER = Pattern.compile(
            "매년|겨울철?|동절기|동계|여름철?|하절기|하계|기간|까지|은|는|[\\s,.:()]");

    private static final Map<Character, DayOfWeek> DAY_BY_CHAR = Map.of(
            '월', DayOfWeek.MONDAY,
            '화', DayOfWeek.TUESDAY,
            '수', DayOfWeek.WEDNESDAY,
            '목', DayOfWeek.THURSDAY,
            '금', DayOfWeek.FRIDAY,
            '토', DayOfWeek.SATURDAY,
            '일', DayOfWeek.SUNDAY
    );

    /** 날짜 휴무를 절마다 모으는 그릇. 나중에 나온 예외가 뺄 수 있도록 종류별로 나눠 담는다. */
    private record Closings(Set<MonthDay> monthDays, Set<LocalDate> lunarDates, Set<LocalDate> holidays,
                            Set<DayOfWeek> weekend) {
    }

    private OperatingHoursParser() {
    }

    /** @param holidays 공휴일 날짜. 자료가 없는 해의 공휴일은 휴무 판단에서 빠진다 */
    public static OperatingHours parse(String useTime, String restDate, Set<LocalDate> holidays) {
        try {
            String time = clean(useTime);
            String rest = joinHolidayPhrases(OFFICE_HOLIDAY.matcher(clean(restDate)).replaceAll("공휴일"));

            int[] hours = parseTimeRange(time);
            boolean timeRecognized = hours != null || (!time.isEmpty() && ALWAYS_OPEN.matcher(time).find());

            Closings closings = parseClosedDates(rest, holidays);
            Set<DayOfWeek> closedDays = parseClosedDays(rest);
            closedDays.addAll(closings.weekend());
            Set<MonthDay> closedMonthDays = closings.monthDays();
            Set<LocalDate> closedDates = closings.lunarDates();
            closedDates.addAll(closings.holidays());
            Set<LocalDate> openDates = new HashSet<>();
            shiftClosingOffHolidays(rest, holidays, closedDays, closedMonthDays, openDates, closedDates);
            boolean restRecognized = !closedDays.isEmpty() || !closedMonthDays.isEmpty() || !closedDates.isEmpty()
                    || (!rest.isEmpty() && NO_REST.matcher(rest).find());

            if (!timeRecognized && !restRecognized) {
                return OperatingHours.unknown();
            }
            return new OperatingHours(
                    hours == null ? null : hours[0],
                    hours == null ? null : hours[1],
                    closedDays,
                    closedMonthDays,
                    closedDates,
                    openDates,
                    true);
        } catch (RuntimeException e) {
            // 파싱 실패가 일정 생성을 막아서는 안 된다. 정보 없음으로 처리하고 넘어간다.
            return OperatingHours.unknown();
        }
    }

    /** 줄바꿈은 휴무를 나누는 구분자지만, "일요일을(줄바꿈)제외한 공휴일" 처럼 한 표기 안에 낀 것은 공백으로 바꾼다. */
    private static String joinHolidayPhrases(String text) {
        String singleSpaced = SPACES.matcher(text).replaceAll(spaces -> spaces.group().contains("\n") ? "\n" : " ");
        return HOLIDAY_ONLY_DAYS.matcher(singleSpaced)
                .replaceAll(phrase -> Matcher.quoteReplacement(phrase.group().replace('\n', ' ')));
    }

    /**
     * 마지막 닫는 글자까지만 잘라 준다. {@code <[^>]*>} 같은 패턴은 닫히지 않은 여는 글자마다 끝까지 다시 훑어
     * 길이의 제곱으로 느려지는데, 그 뒤에는 어차피 일치가 없다.
     */
    private static String upToLast(String text, char closer) {
        return text.substring(0, text.lastIndexOf(closer) + 1);
    }

    /** {@code pattern} 으로 {@code closer} 로 닫히는 구간을 공백으로 바꾼다. */
    private static String blankOut(Pattern pattern, char closer, String text) {
        String closed = upToLast(text, closer);
        return pattern.matcher(closed).replaceAll(" ") + text.substring(closed.length());
    }

    /** @return {개장분, 폐장분} 또는 유효한 시간 범위를 못 찾으면 null */
    private static int[] parseTimeRange(String text) {
        Matcher m = TIME_RANGE.matcher(text);
        // 하절기/동절기처럼 여러 범위가 나열된 경우 계절 판단은 범위 밖이라
        // 유효한 첫 매칭을 쓰되, 휴게시간·매표시간이 앞서 나온 범위는 건너뛴다.
        while (m.find()) {
            String prefix = text.substring(Math.max(0, m.start() - 12), m.start());
            if (BREAK_HINT.matcher(prefix).find()) {
                continue;
            }
            Integer open = toMinuteOfDay(m.group(1), m.group(2));
            Integer close = toMinuteOfDay(m.group(3), m.group(4));
            if (open == null || close == null || open >= close) {
                // 22:00~02:00 같은 자정 넘김 운영은 하루 단위 스케줄링 모델로 표현할 수 없어 미상 처리한다.
                continue;
            }
            return new int[]{open, close};
        }
        return null;
    }

    private static Integer toMinuteOfDay(String hourText, String minuteText) {
        int hour = Integer.parseInt(hourText);
        int minute = (minuteText == null) ? 0 : Integer.parseInt(minuteText);
        if (hour > 23 || minute > 59) {
            return null;
        }
        return hour * 60 + minute;
    }

    /**
     * 요일을 문장 전체에서 무차별로 긁으면 "매주 월요일 휴관 (월요일이 공휴일이면 화요일 휴관)" 이나
     * "월요일 휴무, 화요일~일요일 정상 운영" 에서 영업일까지 휴무로 확정돼 잘못된 재배치를 만든다.
     * 그래서 예외 조항(괄호)과 영업일 서술 구간을 먼저 지워내고, 남은 원문에서 요일을 읽는다.
     * 못 읽는 쪽(제약 없음)은 검증을 건너뛸 뿐이지만, 잘못 읽는 쪽은 멀쩡한 일정을 망가뜨린다.
     * <p>
     * 구간을 골라 담지 않고 지워내는 이유는 한국어가 "수요일, 목요일 휴무" 처럼 키워드를 목록
     * 끝에 붙이고 "매주 월/화" 처럼 목록 구분자와 절 구분자가 같은 문자를 쓰기 때문이다.
     * 남은 부분은 원문 형태를 유지해야 이런 나열을 통째로 읽을 수 있다.
     */
    private static Set<DayOfWeek> parseClosedDays(String text) {
        String yearLong = dropWeekdaysLimitedByMonth(text);
        String withoutNotes = blankOut(PARENTHESES, ')', yearLong);
        String stripped = SEASONAL_WEEKDAYS.matcher(withoutNotes).replaceAll(" ").trim();
        Set<DayOfWeek> days = EnumSet.noneOf(DayOfWeek.class);
        if (stripped.isEmpty() || NO_REST.matcher(stripped).find()) {
            return days;
        }
        String weekly = HOLIDAY_ONLY_DAYS.matcher(stripped.replaceAll(" +", " ")).replaceAll(" ");
        String closing = maskNonClosingSegments(weekly);
        Matcher excluded = DAYS_EXCLUDED_FROM_CLOSING.matcher(closing);
        collectDays(excluded.replaceAll(" "), days);
        excluded.reset().results().forEach(match -> days.removeAll(daysIn(match.group(1))));
        return days;
    }

    /**
     * "매주 화요일 (3~8월)", "매주 화요일 (7~8월 무휴)" 처럼 괄호 안의 달이 앞의 요일을 제한하는 절을 지운다.
     * 정규식 하나로 쓰면 시작 위치와 여는 괄호마다 뒤를 다시 훑어, 닫는 괄호를 기준으로 한 번씩만 본다.
     */
    private static String dropWeekdaysLimitedByMonth(String text) {
        StringBuilder kept = new StringBuilder();
        int copied = 0;
        int from = 0;
        for (int close = text.indexOf(')'); close >= 0; close = text.indexOf(')', from)) {
            String chunk = text.substring(from, close);
            // 여는 괄호는 마지막 휴무 말보다 뒤, 마지막 달보다 앞에 있어야 한다.
            int open = chunk.indexOf('(', lastStart(OWN_CLOSING, chunk) + 1);
            if (open >= 0 && open < lastStart(MONTH_ONLY, chunk)) {
                int start = from + open;
                while (start > copied && LIMITED_CLAUSE_STARTS.indexOf(text.charAt(start - 1)) < 0) {
                    start--;
                }
                kept.append(text, copied, start).append(' ');
                copied = close + 1;
            }
            from = close + 1;
        }
        return kept.append(text, copied, text.length()).toString();
    }

    /** @return 마지막 일치가 시작하는 위치. 없으면 -1 */
    private static int lastStart(Pattern pattern, String text) {
        Matcher matcher = pattern.matcher(text);
        int start = -1;
        while (matcher.find()) {
            start = matcher.start();
        }
        return start;
    }

    /** 영업일 나열·요일 범위·월간 규칙 구간을 같은 길이의 공백으로 덮어 원문 위치를 보존한다. */
    private static String maskNonClosingSegments(String text) {
        StringBuilder masked = new StringBuilder(text);
        Matcher delimiter = CLAUSE_DELIMITER.matcher(text);
        int from = 0;
        while (true) {
            boolean last = !delimiter.find();
            int to = last ? text.length() : delimiter.start();
            String segment = text.substring(from, to);
            boolean closing = CLOSE_KEYWORD.matcher(segment).find();
            // 요일 범위만으로는 영업일인지 휴무인지 알 수 없다. restDate 문맥이므로
            // 영업을 명시한 구간만 버리고, 나머지 범위는 휴무 범위로 읽는다.
            boolean describesOpenDays = !closing && OPEN_KEYWORD.matcher(segment).find();
            // 월간·격주 규칙은 구간 단위로만 버린다. 문장 전체를 버리면 같이 적힌 매주 휴무까지 놓친다.
            if (describesOpenDays || NON_WEEKLY_RULE.matcher(segment).find()) {
                masked.replace(from, to, " ".repeat(to - from));
            }
            if (last) {
                return masked.toString();
            }
            from = delimiter.end();
        }
    }

    private static void collectDays(String clause, Set<DayOfWeek> days) {
        // "매주 화요일~수요일" 은 화·수 이틀 휴무다. 양 끝만 담으면 사이 요일을 놓친다.
        Matcher range = DAY_RANGE.matcher(clause);
        while (range.find()) {
            DayOfWeek start = DAY_BY_CHAR.get(range.group(1).charAt(0));
            DayOfWeek end = DAY_BY_CHAR.get(range.group(2).charAt(0));
            if (start == null || end == null) {
                continue;
            }
            // "토요일~월요일" 처럼 주말을 가로지르면 한 바퀴 돈다. 7회로 끊어 무한 순회를 막는다.
            DayOfWeek cursor = start;
            for (int i = 0; i < DayOfWeek.values().length; i++) {
                days.add(cursor);
                if (cursor == end) {
                    break;
                }
                cursor = cursor.plus(1);
            }
        }
        Matcher withSuffix = DAY_WITH_SUFFIX.matcher(clause);
        while (withSuffix.find()) {
            days.add(DAY_BY_CHAR.get(withSuffix.group(1).charAt(0)));
        }
        Matcher shortForm = WEEKLY_SHORT.matcher(clause);
        while (shortForm.find()) {
            for (char c : shortForm.group(1).toCharArray()) {
                DayOfWeek day = DAY_BY_CHAR.get(c);
                if (day != null) {
                    days.add(day);
                }
            }
        }
    }

    /** DAY_LIST 로 찾은 요일 목록을 펼친다. */
    private static Set<DayOfWeek> daysIn(String dayList) {
        Set<DayOfWeek> days = EnumSet.noneOf(DayOfWeek.class);
        collectDays(dayList, days);
        // "토·일요일" 의 앞 요일은 '요일' 이 생략돼 있어 글자로 읽는다.
        for (char c : dayList.replace("요일", "").toCharArray()) {
            DayOfWeek day = DAY_BY_CHAR.get(c);
            if (day != null) {
                days.add(day);
            }
        }
        return days;
    }

    /**
     * 요일과 달리 절 전체를 아는 말로 풀어낼 수 있을 때만 휴무로 읽는다.
     * "정상운영", "제외", "공휴일인 경우" 처럼 뜻을 뒤집는 말을 하나씩 걸러내면 반드시 빠뜨리기 때문이다.
     * 읽지 못한 절이 언급한 날짜는 "설·추석 당일 (단, 추석은 정상운영)" 같은 예외일 수 있어 다른 절에서 읽었더라도 뺀다.
     */
    private static Closings parseClosedDates(String text, Set<LocalDate> holidays) {
        String normalized = text.replaceAll("[ㆍ・‧•∙⋅]", "·")
                .replace("신정", "1월 1일")
                .replaceAll("근로자의\\s*날|노동절", "5월 1일")
                .replace("삼일절", "3월 1일")
                .replace("어린이날", "5월 5일")
                .replace("현충일", "6월 6일")
                .replace("제헌절", "7월 17일")
                .replace("광복절", "8월 15일")
                .replace("개천절", "10월 3일")
                .replace("한글날", "10월 9일")
                .replaceAll("성탄절|크리스마스(?!\\s*이브)", "12월 25일")
                // 절 구분자인 '/' 로 이은 "설/추석 전날" 도 "설·추석 전날" 과 같은 뜻이다.
                .replaceAll("(설날?|구정)\\s*/\\s*추석", "$1·추석");
        boolean yearRound = YEAR_ROUND.matcher(normalized).find();
        // 따로 적힌 휴무가 있으면 '제외' 는 연중무휴가 아니라 그 휴무에서 뺀다는 뜻이다.
        boolean excludedMeansClosed = yearRound && !CLOSED_WORD.matcher(normalized).find();

        Closings closings = new Closings(
                new HashSet<>(), new HashSet<>(), new HashSet<>(), EnumSet.noneOf(DayOfWeek.class));
        List<String> unread = new ArrayList<>();
        for (String clause : splitDateClauses(normalized)) {
            // "설날(당일)", "11월~3월 (겨울 휴관)" 처럼 괄호가 본문을 잇는 경우를 먼저 본다.
            String whole = clause.replaceAll("[()]", " ");
            List<String> notes = PARENTHESES.matcher(upToLast(clause, ')'))
                    .results().map(MatchResult::group).toList();
            // "공휴일(설·추석 당일)" 은 괄호가 어느 공휴일인지 좁힌 것이라 공휴일마다 쉰다는 뜻이 아니다.
            boolean narrowed = notes.stream().anyMatch(note -> EXPLICIT_DATE.matcher(note).find());
            if (readMonthRange(whole, closings.monthDays())
                    || readDates(whole, yearRound, excludedMeansClosed, narrowed ? Set.of() : holidays, closings)) {
                continue;
            }
            // 괄호까지 한 번에 풀리지 않으면 괄호 안은 예외로만 본다. "1월 1일(정상운영)" 처럼 바깥 날짜의 뜻을
            // 바꾸는 말일 수 있어, 안내 문구이거나 어느 날짜의 예외인지 밝힌 경우에만 바깥을 읽는다.
            String body = blankOut(PARENTHESES, ')', clause);
            if (!notes.stream().allMatch(OperatingHoursParser::keepsBodyDates)
                    || !readDates(body, yearRound, excludedMeansClosed, holidays, closings)) {
                unread.add(body);
            }
            unread.addAll(notes);
        }
        unread.forEach(part -> removeMentionedDates(part, closings));
        return closings;
    }

    /** 뒤에 처음 나오는 괄호가 ')' 인 구분자는 괄호 안이라 끊지 않는다. 구분자마다 뒤를 훑지 않도록 위치를 이어 간다. */
    private static List<String> splitDateClauses(String text) {
        List<String> clauses = new ArrayList<>();
        Matcher delimiter = DATE_CLAUSE_DELIMITER.matcher(text);
        int from = 0;
        int paren = 0;
        while (delimiter.find()) {
            paren = Math.max(paren, delimiter.end());
            while (paren < text.length() && text.charAt(paren) != '(' && text.charAt(paren) != ')') {
                paren++;
            }
            if (paren < text.length() && text.charAt(paren) == ')') {
                continue;
            }
            clauses.add(text.substring(from, delimiter.start()));
            from = delimiter.end();
        }
        clauses.add(text.substring(from));
        return clauses;
    }

    /** 쉬는 요일이 공휴일이면 그날은 열고 대신 다음날이나 다음 평일에 쉰다는 조건을 날짜로 푼다. */
    private static void shiftClosingOffHolidays(String text, Set<LocalDate> holidays, Set<DayOfWeek> closedDays,
                                                Set<MonthDay> closedMonthDays, Set<LocalDate> openDates,
                                                Set<LocalDate> closedDates) {
        // "월요일과 공휴일이 겹치는 경우", "공휴일과 겹치는 경우" 는 "(월요일이) 공휴일인 경우" 와 같은 뜻이다.
        String sameDay = DAYS_OVERLAPPING_HOLIDAY.matcher(squeeze(text)).replaceAll(overlap ->
                (overlap.group(1) == null ? overlap.group(2) : overlap.group(1)) + "이 공휴일인 경우");
        Matcher shift = HOLIDAY_SHIFT.matcher(OVERLAPPING_HOLIDAY.matcher(sameDay).replaceAll("공휴일인 경우"));
        if (!shift.find()) {
            return;
        }
        DayOfWeek onlyDay = shift.group(1) == null ? null : DAY_BY_CHAR.get(shift.group(1).charAt(0));
        Set<LocalDate> substitutes = new HashSet<>();
        for (LocalDate holiday : holidays) {
            DayOfWeek day = holiday.getDayOfWeek();
            if (!closedDays.contains(day) || (onlyDay != null && onlyDay != day)) {
                continue;
            }
            // 1월 1일이나 설 연휴로 어차피 쉬는 날이면 대신 쉴 이유가 없다.
            if (closedDates.contains(holiday) || closedMonthDays.contains(MonthDay.from(holiday))) {
                continue;
            }
            if (shift.group(5) != null) {
                DayOfWeek substituteDay = DAY_BY_CHAR.get(shift.group(5).charAt(0));
                int daysAhead = Math.floorMod(substituteDay.getValue() - day.getValue(), 7);
                // 앞쪽이 더 가까운 요일이면 공휴일 전에 쉬는지 다음 주에 쉬는지 알 수 없다.
                if (daysAhead == 0 || daysAhead > 3 || (shift.group(4) != null && daysAhead != 1)) {
                    continue;
                }
                openDates.add(holiday);
                substitutes.add(holiday.with(TemporalAdjusters.next(substituteDay)));
                continue;
            }
            openDates.add(holiday);
            if (shift.group(2) == null) {
                continue;
            }
            LocalDate substitute = holiday.plusDays(1);
            while (shift.group(3) == null && (isWeekend(substitute) || holidays.contains(substitute))) {
                substitute = substitute.plusDays(1);
            }
            substitutes.add(substitute);
        }
        // 이틀 연속 쉬는 요일이 모두 공휴일이면 첫날의 다음날도 여는 날이다.
        substitutes.removeAll(openDates);
        closedDates.addAll(substitutes);
    }

    private static boolean isWeekend(LocalDate date) {
        return date.getDayOfWeek() == DayOfWeek.SATURDAY || date.getDayOfWeek() == DayOfWeek.SUNDAY;
    }

    private static boolean keepsBodyDates(String note) {
        return HARMLESS_NOTE.matcher(note).find() || EXPLICIT_DATE.matcher(note).find();
    }

    /** 월 범위는 휴무라고 적혀 있고 요일·시간대 같은 다른 조건이 없을 때만 그 기간 내내 휴무로 읽는다. */
    private static boolean readMonthRange(String clause, Set<MonthDay> monthDays) {
        String rest = squeeze(LEADING_YEAR_ROUND.matcher(clause).replaceFirst(""));
        Matcher range = MONTH_RANGE.matcher(rest);
        if (!CLOSED_WORD.matcher(rest).find() || !range.find()) {
            return false;
        }
        int from = Integer.parseInt(range.group(1));
        int to = Integer.parseInt(range.group(2));
        String others = CLOSED_WORD.matcher(range.replaceFirst(" ")).replaceAll(" ");
        if (!isMonth(from) || !isMonth(to) || !SEASON_FILLER.matcher(others).replaceAll("").isEmpty()) {
            return false;
        }
        // "12월~3월" 은 연말을 넘어 이어지므로 마지막 달에 닿을 때까지 한 달씩 돈다.
        for (Month month = Month.of(from); ; month = month.plus(1)) {
            for (int day = 1; day <= month.maxLength(); day++) {
                monthDays.add(MonthDay.of(month, day));
            }
            if (month.getValue() == to) {
                return true;
            }
        }
    }

    /** @return 절 전체를 풀어냈으면 true. 하나라도 모르는 말이 남으면 아무것도 담지 않고 false */
    private static boolean readDates(String clause, boolean yearRound, boolean excludedMeansClosed,
                                     Set<LocalDate> holidays, Closings closings) {
        String rest = squeeze(LEADING_YEAR_ROUND.matcher(clause).replaceFirst(""));
        // 연중무휴와 함께 적힌 날짜는 쉬는 날인지 그날도 연다는 뜻인지 갈리므로 휴무·제외가 명시돼야 읽는다.
        if (yearRound && !CLOSED_WORD.matcher(rest).find()) {
            Matcher excluded = EXCLUDED_FROM_YEAR_ROUND.matcher(rest);
            if (!excludedMeansClosed || !excluded.find()) {
                return false;
            }
            rest = excluded.replaceFirst("");
        }

        Set<LocalDate> lunarDates = new HashSet<>();
        Matcher lunar = LUNAR_CLOSING.matcher(rest);
        while (lunar.find()) {
            collectLunarDates(lunar.group(1), lunar.group(2), lunarDates);
        }
        rest = lunar.replaceAll(" ");

        Set<MonthDay> solarDates = new HashSet<>();
        Matcher solar = MONTH_DAY.matcher(rest);
        while (solar.find()) {
            int month = Integer.parseInt(solar.group(1));
            int day = Integer.parseInt(solar.group(2));
            if (!isMonth(month) || day < 1 || day > Month.of(month).maxLength()) {
                return false;
            }
            solarDates.add(MonthDay.of(month, day));
        }
        rest = solar.replaceAll(" ");

        Set<LocalDate> closedHolidays = new HashSet<>();
        // "공휴일 (일요일을 제외한 공휴일)", "공휴일 (일요일과 공휴일이 겹치는 경우 휴무)" 처럼
        // 한 절에 되풀이해 적으면 요일을 밝힌 쪽이 뜻을 좁힌 것이다.
        boolean everyHoliday = true;
        Matcher overlap = CLOSED_ON_OVERLAP.matcher(rest);
        // "매월 첫째 일요일과 공휴일이 겹치는 경우" 는 겹치는 날마다 쉬는 것이 아니다.
        boolean nonWeekly = NON_WEEKLY_RULE.matcher(rest).find();
        while (overlap.find()) {
            everyHoliday = false;
            if (nonWeekly) {
                return false;
            }
            Set<DayOfWeek> days = daysIn(overlap.group(1) == null ? overlap.group(2) : overlap.group(1));
            holidays.stream().filter(date -> days.contains(date.getDayOfWeek())).forEach(closedHolidays::add);
        }
        rest = overlap.replaceAll(" ");
        Matcher except = HOLIDAY_EXCEPT_DAYS.matcher(rest);
        while (except.find()) {
            everyHoliday = false;
            Set<DayOfWeek> days = daysIn(except.group(1));
            holidays.stream().filter(date -> !days.contains(date.getDayOfWeek())).forEach(closedHolidays::add);
        }
        rest = except.replaceAll(" ");

        if (!isOnlyFiller(CLOSED_WORD.matcher(rest).replaceAll(" "))) {
            return false;
        }
        closings.monthDays().addAll(solarDates);
        closings.lunarDates().addAll(lunarDates);
        closings.holidays().addAll(closedHolidays);
        if (everyHoliday && PUBLIC_HOLIDAY.matcher(rest).find()) {
            closings.holidays().addAll(holidays);
        }
        // "매월 둘째 주말" 은 매주 쉬는 것이 아니다.
        if (rest.contains("주말") && !NON_WEEKLY_RULE.matcher(rest).find()) {
            closings.weekend().addAll(EnumSet.of(DayOfWeek.SATURDAY, DayOfWeek.SUNDAY));
        }
        return true;
    }

    /** 앞에서부터 요일 나열이나 {@link #DATE_FILLER} 로 빠짐없이 덮이는지. */
    private static boolean isOnlyFiller(String text) {
        Matcher link = DAY_LINK.matcher(text);
        Matcher fullDay = FULL_DAY.matcher(text);
        Matcher filler = DATE_FILLER.matcher(text).useTransparentBounds(true);
        int at = 0;
        while (at < text.length()) {
            // 공백에서 패턴을 시작하면 긴 공백을 자리마다 다시 훑는다.
            if (Character.isWhitespace(text.charAt(at))) {
                at++;
                continue;
            }
            int end = dayListEnd(link, fullDay, at);
            if (end < 0) {
                if (!filler.region(at, text.length()).lookingAt()) {
                    return false;
                }
                end = filler.end();
            }
            at = end;
        }
        return true;
    }

    /** @return {@code at} 에서 시작해 'X요일' 로 끝나는 가장 긴 요일 나열의 끝. 그런 나열이 아니면 -1 */
    private static int dayListEnd(Matcher link, Matcher fullDay, int at) {
        int end = -1;
        int next = at;
        while (true) {
            if (fullDay.region(next, fullDay.regionEnd()).lookingAt()) {
                end = fullDay.end();
            }
            if (!link.region(next, link.regionEnd()).lookingAt()) {
                return end;
            }
            next = link.end();
        }
    }

    private static void collectLunarDates(String names, String days, Set<LocalDate> dates) {
        Set<Integer> offsets = new HashSet<>();
        if (days == null || days.contains("당일") || days.equals("연휴")) {
            offsets.add(0);
        }
        if (days != null && (days.contains("전") || days.equals("연휴"))) {
            offsets.add(-1);
        }
        if (days != null && (days.contains("익") || days.contains("다음") || days.equals("연휴"))) {
            offsets.add(1);
        }
        boolean both = names.contains("명절");
        for (int offset : offsets) {
            if (both || names.contains("설") || names.contains("구정")) {
                LunarHoliday.SEOLLAL.dates().forEach(date -> dates.add(date.plusDays(offset)));
            }
            if (both || names.contains("석")) {
                LunarHoliday.CHUSEOK.dates().forEach(date -> dates.add(date.plusDays(offset)));
            }
        }
    }

    private static void removeMentionedDates(String clause, Closings closings) {
        if (LUNAR_MENTION.matcher(clause).find()) {
            closings.lunarDates().clear();
        }
        // 공휴일·주말은 걸리는 날이 많아, 읽지 못한 말이 남으면 휴무로 확정하지 않는다.
        // 뺄 날짜만 적은 예외면 공휴일은 그 날짜만 빼면 되지만, 요일로 담는 주말에서는 뺄 수 없다.
        if (!isUnrelatedNote(clause)) {
            closings.weekend().clear();
            if (!DATE_EXCEPTION.matcher(MONTH_DAY.matcher(clause).replaceAll(" ")).matches()
                    || !MONTH_DAY.matcher(clause).find()) {
                closings.holidays().clear();
            }
        }
        MONTH_DAY.matcher(clause).results().forEach(solar -> {
            int month = Integer.parseInt(solar.group(1));
            int day = Integer.parseInt(solar.group(2));
            closings.monthDays().removeIf(date -> date.getMonthValue() == month && date.getDayOfMonth() == day);
            closings.holidays().removeIf(date -> date.getMonthValue() == month && date.getDayOfMonth() == day);
        });
        // "1~2월 정상운영", "1월 1일~3일 정상운영" 처럼 기간을 말하면 어디까지 여는지 따지지 않고 모두 뺀다.
        if (MONTH_ONLY.matcher(clause).find() || DATE_SPAN.matcher(clause).find()) {
            closings.monthDays().clear();
        }
    }

    /** 읽지 못한 절이 "연중무휴" 뿐이거나 쉬는 날을 말하지 않는 문의 안내인지. */
    private static boolean isUnrelatedNote(String clause) {
        return YEAR_ROUND.matcher(clause).replaceAll(" ").isBlank()
                || (CONTACT_NOTE.matcher(clause).find() && !MENTIONS_CLOSING_DAY.matcher(clause).find());
    }

    /** 공백을 하나로 줄인다. 패턴마다 임의 길이의 공백을 허용하면 긴 입력에서 되짚기가 크게 늘어난다. */
    private static String squeeze(String text) {
        return text.replaceAll("\\s+", " ").trim();
    }

    private static boolean isMonth(int value) {
        return value >= 1 && value <= 12;
    }

    private static String clean(String raw) {
        if (raw == null) {
            return "";
        }
        return blankOut(HTML_TAG, '>', raw)
                .replace("&nbsp;", " ")
                // 웹 원문에서 넘어온 non-breaking space 는 정규식 \s 로 잡히지 않아 먼저 치환한다.
                .replace(' ', ' ')
                .trim();
    }
}
