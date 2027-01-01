package travel_agency.pick_trip.domain.auth.oauth2;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.oauth2.client.userinfo.DefaultOAuth2UserService;
import org.springframework.security.oauth2.client.userinfo.OAuth2UserRequest;
import org.springframework.security.oauth2.client.userinfo.OAuth2UserService;
import org.springframework.security.oauth2.core.OAuth2AuthenticationException;
import org.springframework.security.oauth2.core.user.OAuth2User;
import org.springframework.stereotype.Service;
import travel_agency.pick_trip.domain.auth.oauth2.userinfo.OAuth2UserInfo;
import travel_agency.pick_trip.domain.auth.oauth2.userinfo.OAuth2UserInfoFactory;
import travel_agency.pick_trip.domain.auth.service.SocialUserService;
import travel_agency.pick_trip.domain.user.entity.User;
import travel_agency.pick_trip.gloal.error.ErrorCode;
import travel_agency.pick_trip.gloal.error.exception.OAuthProviderException;

@Slf4j
@Service
@RequiredArgsConstructor
public class CustomOAuth2UserService implements OAuth2UserService<OAuth2UserRequest, OAuth2User> {

    private final DefaultOAuth2UserService delegate = new DefaultOAuth2UserService();
    private final SocialUserService socialUserService;

    /** 공급자 응답을 기다리는 동안 DB 연결을 쥐지 않도록 사용자 저장만 트랜잭션으로 묶는다. */
    @Override
    public OAuth2User loadUser(OAuth2UserRequest userRequest) throws OAuth2AuthenticationException {
        OAuth2User oAuth2User = delegate.loadUser(userRequest);
        String registrationId = userRequest.getClientRegistration().getRegistrationId();
        OAuth2UserInfo userInfo = OAuth2UserInfoFactory.of(registrationId, oAuth2User.getAttributes());

        if (userInfo.providerUserId() == null) {
            log.error("OAuth2 사용자 정보에 식별자가 없습니다 - registrationId: {}", registrationId);
            throw new OAuthProviderException(ErrorCode.AUTH_PROVIDER_ERROR);
        }

        User user = socialUserService.loginOrRegister(userInfo);
        return new OAuth2UserAdapter(user, oAuth2User.getAttributes());
    }
}
