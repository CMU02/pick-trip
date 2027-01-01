package travel_agency.pick_trip.domain.auth.service;

import java.util.Optional;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import travel_agency.pick_trip.domain.auth.oauth2.userinfo.OAuth2UserInfo;
import travel_agency.pick_trip.domain.user.entity.User;
import travel_agency.pick_trip.domain.user.repository.UserRepository;

/** 공급자가 확인해 준 사용자를 회원과 잇는다. 모든 소셜 로그인이 같은 규칙을 쓴다. */
@Slf4j
@Service
@RequiredArgsConstructor
public class SocialUserService {

    private final UserRepository userRepository;

    /**
     * 이미 가입한 회원을 로그인시킨다. 회원이 아니면 아무것도 저장하지 않는다.
     * 탈퇴 유예 중이면 계정을 복구하고, 닉네임·프로필 이미지를 최신 공급자 정보로 동기화한다.
     * 이메일은 최초 가입 시만 저장하고 이후 변경하지 않는다 (동의 항목 변경 방어).
     */
    @Transactional
    public Optional<User> loginMember(OAuth2UserInfo userInfo) {
        return userRepository.findByProviderAndProviderUserId(userInfo.provider(), userInfo.providerUserId())
                .map(existing -> {
                    // 탈퇴 유예 기간(30일) 안에 재로그인하면 탈퇴를 철회하고 계정을 복구한다.
                    if (existing.isDeleted()) {
                        existing.restore();
                        log.info("탈퇴 계정 복구 - uid: {}", existing.getUid());
                    }
                    if (userInfo.hasLatestProfile()) {
                        existing.updateProfile(userInfo.nickname(), userInfo.profileImageUrl());
                    }
                    return existing;
                });
    }

    /** 이미 가입한 회원이면 {@link #loginMember}와 같고, 아니면 새로 저장한다. */
    @Transactional
    public User loginOrRegister(OAuth2UserInfo userInfo) {
        return loginMember(userInfo)
                .orElseGet(() -> userRepository.save(User.builder()
                        .provider(userInfo.provider())
                        .providerUserId(userInfo.providerUserId())
                        .email(userInfo.email())
                        .nickname(userInfo.nickname())
                        .profileImageUrl(userInfo.profileImageUrl())
                        .build()));
    }
}
