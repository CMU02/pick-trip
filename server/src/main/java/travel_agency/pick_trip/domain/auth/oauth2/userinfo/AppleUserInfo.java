package travel_agency.pick_trip.domain.auth.oauth2.userinfo;

import travel_agency.pick_trip.domain.user.entity.OAuthProvider;

/**
 * 검증한 Apple 식별 토큰과 앱이 보낸 이름을 회원 정보로 읽는다.
 *
 * <p>Apple은 이름을 첫 동의 때만 주고 사진은 주지 않으므로, 새로 가입할 때만 이 값을 저장한다.
 *
 * @param providerUserId 토큰의 sub
 * @param email          토큰의 email. 사용자가 이메일을 숨기면 Apple이 만든 전달용 주소다.
 * @param nickname       앱이 보낸 이름. 앞뒤 공백을 없애고 컬럼 길이로 자르며, 비어 있으면 기본 닉네임을 쓴다.
 */
public record AppleUserInfo(String providerUserId, String email, String nickname) implements OAuth2UserInfo {

    private static final String DEFAULT_NICKNAME = "여행자";
    private static final int MAX_NICKNAME_LENGTH = 50;

    public AppleUserInfo {
        email = email == null || email.isBlank() ? null : email;
        nickname = normalize(nickname);
    }

    @Override
    public OAuthProvider provider() {
        return OAuthProvider.APPLE;
    }

    @Override
    public String profileImageUrl() {
        return null;
    }

    @Override
    public boolean hasLatestProfile() {
        return false;
    }

    private static String normalize(String fullName) {
        if (fullName == null || fullName.isBlank()) {
            return DEFAULT_NICKNAME;
        }
        String name = fullName.strip();
        // MySQL의 VARCHAR 길이처럼 코드 포인트로 센다. char로 자르면 이모지가 반으로 잘릴 수 있다.
        if (name.codePointCount(0, name.length()) <= MAX_NICKNAME_LENGTH) {
            return name;
        }
        return name.substring(0, name.offsetByCodePoints(0, MAX_NICKNAME_LENGTH)).stripTrailing();
    }
}
