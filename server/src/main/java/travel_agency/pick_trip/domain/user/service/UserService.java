package travel_agency.pick_trip.domain.user.service;

import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import travel_agency.pick_trip.domain.auth.repository.LoginSessionRepository;
import travel_agency.pick_trip.domain.user.dto.response.UserMeResponse;
import travel_agency.pick_trip.domain.user.entity.User;
import travel_agency.pick_trip.domain.user.repository.UserRepository;
import travel_agency.pick_trip.gloal.error.ErrorCode;
import travel_agency.pick_trip.gloal.error.exception.UserException;

import java.util.UUID;

@Service
@RequiredArgsConstructor
public class UserService {

    private final UserRepository userRepository;
    private final LoginSessionRepository loginSessionRepository;

    @Transactional(readOnly = true)
    public UserMeResponse getMe(UUID uid) {
        User user = userRepository.findById(uid)
                .orElseThrow(() -> new UserException(ErrorCode.USER_NOT_FOUND));

        return new UserMeResponse(
                user.getUid(),
                user.getEmail(),
                user.getNickname(),
                user.getProfileImageUrl(),
                user.getProvider().name(),
                user.getCreatedAt()
        );
    }

    /**
     * 회원 탈퇴(소프트 삭제). 모든 기기의 로그인을 즉시 끝내 재발급을 막는다.
     * 이미 발급된 액세스 토큰은 만료(최대 1시간)까지 유효하다.
     * 30일 뒤 userPurgeJob 이 소유 데이터와 함께 하드 삭제한다.
     */
    @Transactional
    public void withdraw(UUID uid) {
        // 회원 행을 먼저 잠근다. 잠그지 않으면 동시에 진행 중인 로그인이 탈퇴 뒤에 세션을 남길 수 있다.
        User user = userRepository.findByIdForUpdate(uid)
                .orElseThrow(() -> new UserException(ErrorCode.USER_NOT_FOUND));
        user.withdraw();
        loginSessionRepository.deleteAllByUserId(uid);
    }
}
