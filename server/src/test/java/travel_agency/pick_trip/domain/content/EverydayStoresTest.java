package travel_agency.pick_trip.domain.content;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class EverydayStoresTest {

    @Test
    @DisplayName("목록 파일의 매장 6곳을 읽고, 시장은 매장으로 보지 않는다.")
    void readsStores() {
        assertThat(EverydayStores.ids()).containsExactlyInAnyOrder(
                "3307715", "3555918", "3555957", "3555937", "4026430", "2930638");
        // 하동 화개장터, 풍기인삼시장
        assertThat(EverydayStores.contains("132146")).isFalse();
        assertThat(EverydayStores.contains("132535")).isFalse();
        // 영주소백쇼핑몰은 이름과 달리 상설 전통시장이다.
        assertThat(EverydayStores.contains("4267468")).isFalse();
        assertThat(EverydayStores.contains(null)).isFalse();
    }

    @Test
    @DisplayName("그 매장을 찾는 말이 든 키워드만 받는다.")
    void isNamedBy() {
        assertThat(EverydayStores.isNamedBy("4026430", "롯데 하이마트")).isTrue();
        assertThat(EverydayStores.isNamedBy("3307715", "올리브영 영주")).isTrue();
        assertThat(EverydayStores.isNamedBy("3307715", "영주")).isFalse();
        assertThat(EverydayStores.isNamedBy("2930638", null)).isFalse();
        assertThat(EverydayStores.isNamedBy("1", "마트")).isFalse();
    }

    @Test
    @DisplayName("형식이 틀린 행은 건너뛰고, 찾는 말의 빈칸과 대소문자를 고른다.")
    void skipsBrokenLines() {
        assertThat(EverydayStores.parse(List.of("# 설명", "", "1\t이름", "3\t이름\t ; ", "2\t이름\t가 게;; E-Mart")))
                .isEqualTo(Map.of("2", List.of("가게", "e-mart")));
    }
}
