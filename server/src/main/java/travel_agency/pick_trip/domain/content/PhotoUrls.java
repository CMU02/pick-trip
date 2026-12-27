package travel_agency.pick_trip.domain.content;

import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 사진 주소 규칙. 앱은 보안 연결만 허용하는데 관광공사 주소 일부가 {@code http}로 온다.
 * 다른 호스트는 {@code https}가 열린다는 보장이 없어 관광공사 도메인만 바꾼다.
 */
public final class PhotoUrls {

    private static final String VISITKOREA_HOST = "(?=([a-z0-9.-]*\\.)?visitkorea\\.or\\.kr([/?#]|$))";
    private static final Pattern INSECURE_VISITKOREA =
            Pattern.compile("^http://" + VISITKOREA_HOST, Pattern.CASE_INSENSITIVE);
    private static final Pattern ANY_VISITKOREA =
            Pattern.compile("^https?://" + VISITKOREA_HOST, Pattern.CASE_INSENSITIVE);

    private PhotoUrls() {
    }

    public static String secure(String url) {
        return url == null ? null : INSECURE_VISITKOREA.matcher(url).replaceFirst("https://");
    }

    /**
     * 같은 사진이 저장돼 있을 수 있는 주소들. 예전에 저장한 행은 {@code http}로 남아 있어,
     * 주소로 행을 찾을 때는 어느 쪽으로 받았든 둘 다 봐야 한다.
     */
    public static List<String> storedForms(String url) {
        Matcher matcher = ANY_VISITKOREA.matcher(url);
        return matcher.find()
                ? List.of(matcher.replaceFirst("http://"), matcher.replaceFirst("https://"))
                : List.of(url);
    }
}
