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
}
