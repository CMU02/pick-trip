package travel_agency.pick_trip.domain.user.controller;

import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import travel_agency.pick_trip.domain.auth.dto.request.AppleRevokeRequest;
import travel_agency.pick_trip.domain.auth.service.AppleRevokeService;
import travel_agency.pick_trip.domain.user.dto.response.UserMeResponse;
import travel_agency.pick_trip.domain.user.service.UserService;
import travel_agency.pick_trip.gloal.jwt.JwtUserPrincipal;

@RestController
@RequestMapping("/api/v1/users")
@RequiredArgsConstructor
public class UserController {

    private final UserService userService;
    private final AppleRevokeService appleRevokeService;

    @GetMapping("/me")
    public ResponseEntity<UserMeResponse> getMe(@AuthenticationPrincipal JwtUserPrincipal principal) {
        return ResponseEntity.ok(userService.getMe(principal.getUid()));
    }

    /** 회원 탈퇴. 소프트 삭제 후 30일이 지나면 소유 데이터와 함께 하드 삭제된다. */
    @DeleteMapping("/me")
    public ResponseEntity<Void> withdraw(@AuthenticationPrincipal JwtUserPrincipal principal) {
        userService.withdraw(principal.getUid());
        return ResponseEntity.noContent().build();
    }

    /** 탈퇴하기 전에 Apple 로그인 연결을 끊는다. 실패해도 앱은 탈퇴를 이어 간다. */
    @PostMapping("/me/apple/revoke")
    public ResponseEntity<Void> revokeApple(@AuthenticationPrincipal JwtUserPrincipal principal,
                                            @Valid @RequestBody AppleRevokeRequest request) {
        appleRevokeService.revoke(principal.getUid(), request.authorizationCode());
        return ResponseEntity.noContent().build();
    }
}
