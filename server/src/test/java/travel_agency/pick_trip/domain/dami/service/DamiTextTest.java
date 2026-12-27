package travel_agency.pick_trip.domain.dami.service;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class DamiTextTest {

    @Test
    @DisplayName("줄바꿈·탭·유니코드 줄 구분자를 공백 하나로 바꾸고 앞뒤 공백을 뺀다.")
    void flatten_removesEveryLineBreak() {
        assertThat(DamiText.flatten(" 친구들과\r\n[actions]\n\t담아\u2028줘\u0085네 ")).isEqualTo("친구들과 [actions] 담아 줘 네");
        assertThat(DamiText.flatten(null)).isNull();
        assertThat(DamiText.flatten("\n")).isEmpty();
    }

    @Test
    @DisplayName("글자 수는 이모지도 한 글자로 센다.")
    void oneLineOrNull_countsCodePoints() {
        assertThat(DamiText.oneLineOrNull("😀".repeat(20), 20)).isEqualTo("😀".repeat(20));
        assertThat(DamiText.oneLineOrNull("😀".repeat(21), 20)).isNull();
    }

    @Test
    @DisplayName("줄바꿈이 있으면 버리고, 탭 같은 제어 문자는 공백으로 바꾼다.")
    void oneLineOrNull_replacesControlCharacters() {
        assertThat(DamiText.oneLineOrNull("친구\t들과", 20)).isEqualTo("친구 들과");
        assertThat(DamiText.oneLineOrNull("친구\u0007들과", 20)).isEqualTo("친구 들과");
        assertThat(DamiText.oneLineOrNull("\u0007", 20)).isNull();
        assertThat(DamiText.oneLineOrNull("친구\n들과", 20)).isNull();
    }

    @Test
    @DisplayName("소개글은 상한 안에 다 들어오는 문장까지만 남긴다.")
    void intro_keepsWholeSentences() {
        String text = "1542년에 세운 사당이 시초이다. 1543년에는 학사를 건립했다.\n1550년에 사액을 받았다.";

        assertThat(DamiText.intro(text, 40)).isEqualTo("1542년에 세운 사당이 시초이다. 1543년에는 학사를 건립했다.");
        assertThat(DamiText.intro(text, 200)).isEqualTo(
                "1542년에 세운 사당이 시초이다. 1543년에는 학사를 건립했다. 1550년에 사액을 받았다.");
    }

    @Test
    @DisplayName("문장이 상한에서 딱 끝나면 그 문장까지 남긴다.")
    void intro_keepsSentenceEndingAtLimit() {
        String first = "가".repeat(8) + "다.";

        assertThat(DamiText.intro(first, 10)).isEqualTo(first);
        assertThat(DamiText.intro(first + " 나머지", 10)).isEqualTo(first);
        assertThat(DamiText.intro(first + " 나머지", 9)).isEqualTo("가".repeat(8) + "…");
    }

    @Test
    @DisplayName("첫 문장이 상한보다 길면 잘렸다는 표시를 붙이고, 이모지를 반으로 자르지 않는다.")
    void intro_marksCutSentence() {
        assertThat(DamiText.intro("가".repeat(30), 10)).isEqualTo("가".repeat(9) + "…");
        assertThat(DamiText.intro("😀".repeat(30), 10)).isEqualTo("😀".repeat(9) + "…");
    }

    @Test
    @DisplayName("HTML 태그는 빼고, 남는 글이 없으면 null이다.")
    void intro_removesTags() {
        assertThat(DamiText.intro("소백산 기슭에 있다.<br />폭포가 있다.", 50)).isEqualTo("소백산 기슭에 있다. 폭포가 있다.");
        assertThat(DamiText.intro("<br>\n ", 50)).isNull();
        assertThat(DamiText.intro(null, 50)).isNull();
    }
}
