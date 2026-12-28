package travel_agency.pick_trip.domain.share.service;

import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import travel_agency.pick_trip.domain.itinerary.entity.Itinerary;
import travel_agency.pick_trip.domain.itinerary.repository.ItineraryRepository;
import travel_agency.pick_trip.domain.share.dto.response.ShareCreateResponse;
import travel_agency.pick_trip.domain.share.dto.response.SharedItineraryResponse;
import travel_agency.pick_trip.domain.share.entity.ShareToken;
import travel_agency.pick_trip.domain.share.repository.ShareTokenRepository;
import travel_agency.pick_trip.domain.user.repository.UserRepository;
import travel_agency.pick_trip.gloal.error.ErrorCode;
import travel_agency.pick_trip.gloal.error.exception.ItineraryException;
import travel_agency.pick_trip.gloal.error.exception.ShareException;

/**
 * 일정 공유 유스케이스.
 * 소유자만 공유 링크를 생성할 수 있고, 공개 조회는 활성 토큰으로만 가능하다.
 */
@Service
@RequiredArgsConstructor
public class ShareService {

    private final ShareTokenRepository shareTokenRepository;
    private final ItineraryRepository itineraryRepository;
    private final UserRepository userRepository;

    /** 클라이언트가 그대로 복사·전달할 수 있는 공유 링크의 접두사. 배포 환경마다 다르므로 설정으로 주입한다. */
    @Value("${app.share.link-base-url}")
    private String shareLinkBaseUrl;

    /**
     * 일정의 공유 링크를 생성한다. 이미 활성 토큰이 있으면 재사용한다(멱등).
     */
    @Transactional
    public ShareCreateResponse createShare(UUID userId, UUID itineraryId) {
        Itinerary itinerary = findOwned(userId, itineraryId);
        ShareToken shareToken = shareTokenRepository.findByItineraryIdAndActiveTrue(itinerary.getItineraryId())
                .orElseGet(() -> shareTokenRepository.save(ShareToken.builder()
                        .itineraryId(itinerary.getItineraryId())
                        .token(generateToken())
                        .build()));
        return ShareCreateResponse.from(shareToken, shareLinkBaseUrl);
    }

    /**
     * 공유 토큰으로 공개 일정을 조회한다(비로그인 허용). 일정 주인이 탈퇴한 상태면 없는 링크로 답한다.
     */
    @Transactional(readOnly = true)
    public SharedItineraryResponse getSharedItinerary(String token) {
        ShareToken shareToken = shareTokenRepository.findByTokenAndActiveTrue(token)
                .orElseThrow(() -> new ShareException(ErrorCode.SHARE_ITINERARY_NOT_FOUND));
        Itinerary itinerary = itineraryRepository.findWithDaysById(shareToken.getItineraryId())
                .orElseThrow(() -> new ShareException(ErrorCode.SHARE_ITINERARY_NOT_FOUND));
        // 탈퇴할 때 토큰을 지우지 않고 조회할 때 확인한다. 유예 기간 안에 계정을 복구하면 같은 링크가 다시 열려야 하고,
        // 링크를 언제 만들었는지와 관계없이 주인의 지금 상태를 따라야 하기 때문이다.
        if (!userRepository.existsByUidAndDeletedFalse(itinerary.getUserId())) {
            throw new ShareException(ErrorCode.SHARE_ITINERARY_NOT_FOUND);
        }
        return SharedItineraryResponse.from(itinerary);
    }

    private Itinerary findOwned(UUID userId, UUID itineraryId) {
        Itinerary itinerary = itineraryRepository.findWithDaysById(itineraryId)
                .orElseThrow(() -> new ItineraryException(ErrorCode.ITINERARY_NOT_FOUND));
        if (!itinerary.isOwnedBy(userId)) {
            throw new ItineraryException(ErrorCode.ITINERARY_NOT_FOUND);
        }
        return itinerary;
    }

    /**
     * 예측 불가능한 공유 토큰을 생성한다 (UUID 기반, 하이픈 제거 32자).
     */
    private String generateToken() {
        return UUID.randomUUID().toString().replace("-", "");
    }
}
