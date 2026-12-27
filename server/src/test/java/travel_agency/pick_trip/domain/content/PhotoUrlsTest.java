package travel_agency.pick_trip.domain.content;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.NullAndEmptySource;
import org.junit.jupiter.params.provider.ValueSource;

class PhotoUrlsTest {

    @ParameterizedTest
    @CsvSource({
            "http://tong.visitkorea.or.kr/cms/a.jpg, https://tong.visitkorea.or.kr/cms/a.jpg",
            "HTTP://visitkorea.or.kr/a.jpg, https://visitkorea.or.kr/a.jpg",
            "https://tong.visitkorea.or.kr/a.jpg, https://tong.visitkorea.or.kr/a.jpg",
            "http://example.com/a.jpg, http://example.com/a.jpg",
            "http://notvisitkorea.or.kr/a.jpg, http://notvisitkorea.or.kr/a.jpg",
            "http://visitkorea.or.kr.example.com/a.jpg, http://visitkorea.or.kr.example.com/a.jpg",
            "http://example.com/?u=http://tong.visitkorea.or.kr/a.jpg, http://example.com/?u=http://tong.visitkorea.or.kr/a.jpg",
    })
    @DisplayName("관광공사 주소만 https로 바꾼다")
    void secureOnlyVisitKorea(String url, String expected) {
        // when
        String secured = PhotoUrls.secure(url);

        // then
        assertThat(secured).isEqualTo(expected);
    }

    @ParameterizedTest
    @ValueSource(strings = {"http://tong.visitkorea.or.kr/a.jpg", "https://tong.visitkorea.or.kr/a.jpg"})
    @DisplayName("관광공사 주소는 어느 쪽으로 받아도 http와 https 두 형태를 찾는다")
    void storedFormsOfVisitKorea(String url) {
        // when
        List<String> forms = PhotoUrls.storedForms(url);

        // then
        assertThat(forms).containsExactly(
                "http://tong.visitkorea.or.kr/a.jpg", "https://tong.visitkorea.or.kr/a.jpg");
    }

    @ParameterizedTest
    @ValueSource(strings = {"http://example.com/a.jpg", "https://example.com/a.jpg"})
    @DisplayName("다른 호스트는 받은 주소로만 찾는다")
    void storedFormsOfOthers(String url) {
        // when
        List<String> forms = PhotoUrls.storedForms(url);

        // then
        assertThat(forms).containsExactly(url);
    }

    @ParameterizedTest
    @NullAndEmptySource
    @DisplayName("주소가 없으면 그대로 둔다")
    void keepMissing(String url) {
        // when
        String secured = PhotoUrls.secure(url);

        // then
        assertThat(secured).isEqualTo(url);
    }

    @Test
    @DisplayName("호스트가 비정상으로 길어도 오류 없이 처리한다")
    void secureVeryLongHost() {
        // given
        String host = "a.".repeat(50_000);

        // when
        String secured = PhotoUrls.secure("http://" + host + "visitkorea.or.kr/a.jpg");

        // then
        assertThat(secured).startsWith("https://a.a.");
        assertThat(PhotoUrls.secure("http://" + host + "example.com/a.jpg")).startsWith("http://a.a.");
    }
}
