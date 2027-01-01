package travel_agency.pick_trip.domain.auth.oauth2.userinfo;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.stream.Stream;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import travel_agency.pick_trip.domain.user.entity.OAuthProvider;

@DisplayName("AppleUserInfo")
class AppleUserInfoTest {

    @ParameterizedTest
    @MethodSource("names")
    @DisplayName("이름은 앞뒤 공백을 없애고 50자로 자르며, 비어 있으면 여행자로 둔다.")
    void normalizesNickname(String fullName, String expected) {
        assertThat(new AppleUserInfo("sub", null, fullName).nickname()).isEqualTo(expected);
    }

    static Stream<Arguments> names() {
        return Stream.of(
                Arguments.of(null, "여행자"),
                Arguments.of("", "여행자"),
                Arguments.of(" \t\n ", "여행자"),
                Arguments.of("  홍 길동 ", "홍 길동"),
                Arguments.of("가".repeat(50), "가".repeat(50)),
                Arguments.of("가".repeat(51), "가".repeat(50)),
                // 이모지는 char 두 개지만 컬럼에서는 한 글자다. 중간에서 잘리면 깨진 글자가 남는다.
                Arguments.of("a" + "😀".repeat(60), "a" + "😀".repeat(49)),
                Arguments.of("가".repeat(49) + " 나", "가".repeat(49)));
    }

    @Test
    @DisplayName("프로필 사진은 없고, 빈 이메일은 없는 것으로 보며, 저장된 프로필을 바꾸지 않는다.")
    void hasNoPictureAndKeepsSavedProfile() {
        // given
        AppleUserInfo userInfo = new AppleUserInfo("sub", "", "이름");

        // then
        assertThat(userInfo.provider()).isEqualTo(OAuthProvider.APPLE);
        assertThat(userInfo.email()).isNull();
        assertThat(userInfo.profileImageUrl()).isNull();
        assertThat(userInfo.hasLatestProfile()).isFalse();
    }
}
