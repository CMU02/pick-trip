package travel_agency.pick_trip.domain.dami.service;

import java.util.regex.Pattern;

/** 담이 대화에 오가는 짧은 문장의 한 줄 규칙. */
public final class DamiText {

    /** 줄바꿈·탭 같은 제어 문자와 유니코드 줄 구분자를 포함한 모든 공백. */
    private static final Pattern BLANKS = Pattern.compile("[\\p{Cc}\\p{Z}]+");

    private DamiText() {}

    /** 사용자가 보낸 글이 프롬프트에서 새 줄로 시작해 지시문이나 절 제목처럼 읽히지 않게 한 줄로 만든다. */
    public static String flatten(String text) {
        return text == null ? null : BLANKS.matcher(text).replaceAll(" ").strip();
    }

    /** strip한 문장이 1~max자이고 줄바꿈이 없으면 그 문장(탭 같은 제어 문자는 공백으로), 아니면 null. */
    public static String oneLineOrNull(String text, int max) {
        if (text == null) {
            return null;
        }
        String line = text.strip();
        if (line.isEmpty() || line.codePointCount(0, line.length()) > max || hasLineBreak(line)) {
            return null;
        }
        String flat = flatten(line);
        return flat.isEmpty() ? null : flat;
    }

    /** LF·CR 말고도 화면에서 줄을 나누는 유니코드 줄 구분자를 모두 줄바꿈으로 본다. */
    public static boolean hasLineBreak(String text) {
        return text.chars().anyMatch(c -> c == '\n' || c == '\r' || c == '\u000B' || c == '\f'
                || c == '\u0085' || c == '\u2028' || c == '\u2029');
    }
}
