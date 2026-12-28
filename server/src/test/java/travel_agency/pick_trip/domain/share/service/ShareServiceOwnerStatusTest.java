package travel_agency.pick_trip.domain.share.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.LocalDate;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.boot.jdbc.test.autoconfigure.AutoConfigureTestDatabase;
import org.springframework.boot.jpa.test.autoconfigure.TestEntityManager;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.context.annotation.Import;
import org.testcontainers.containers.MySQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import travel_agency.pick_trip.domain.itinerary.entity.Itinerary;
import travel_agency.pick_trip.domain.region.Region;
import travel_agency.pick_trip.domain.share.entity.ShareToken;
import travel_agency.pick_trip.domain.user.entity.OAuthProvider;
import travel_agency.pick_trip.domain.user.entity.User;
import travel_agency.pick_trip.gloal.error.ErrorCode;
import travel_agency.pick_trip.gloal.error.exception.ShareException;

/** 실제 MySQL 로 일정 주인의 탈퇴·복구에 따라 공유 링크가 닫히고 다시 열리는지 검증한다. */
@DataJpaTest
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@Testcontainers
@Import(ShareService.class)
class ShareServiceOwnerStatusTest {

    private static final String TOKEN = "share-token";

    @Container
    @ServiceConnection
    static final MySQLContainer<?> MYSQL = new MySQLContainer<>("mysql:8.4");

    @Autowired
    private ShareService shareService;

    @Autowired
    private TestEntityManager entityManager;

    @Test
    @DisplayName("탈퇴하면 공유 링크가 닫히고, 계정을 복구하면 같은 링크가 다시 열린다.")
    void closesOnWithdrawAndReopensOnRestore() {
        // given
        UUID ownerId = entityManager.persistAndGetId(User.builder()
                .provider(OAuthProvider.KAKAO)
                .providerUserId("owner")
                .nickname("주인")
                .build(), UUID.class);
        saveSharedItinerary(ownerId);

        // when & then: 활동 중
        assertOpen();

        // when & then: 탈퇴
        entityManager.find(User.class, ownerId).withdraw();
        flushAndClear();
        assertClosed();

        // when & then: 복구
        entityManager.find(User.class, ownerId).restore();
        flushAndClear();
        assertOpen();
    }

    @Test
    @DisplayName("일정 주인의 회원 행이 없으면 공유 링크가 닫힌다.")
    void closedWhenOwnerDoesNotExist() {
        // given
        saveSharedItinerary(UUID.randomUUID());

        // when & then
        assertClosed();
    }

    private void saveSharedItinerary(UUID ownerId) {
        UUID itineraryId = entityManager.persistAndGetId(Itinerary.builder()
                .userId(ownerId)
                .title("하동 1일 여행")
                .region(Region.HADONG)
                .travelDate(LocalDate.of(2026, 8, 9))
                .duration(1)
                .build(), UUID.class);
        entityManager.persist(ShareToken.builder().itineraryId(itineraryId).token(TOKEN).build());
        flushAndClear();
    }

    private void flushAndClear() {
        entityManager.flush();
        entityManager.clear();
    }

    private void assertOpen() {
        assertThat(shareService.getSharedItinerary(TOKEN).title()).isEqualTo("하동 1일 여행");
    }

    private void assertClosed() {
        assertThatThrownBy(() -> shareService.getSharedItinerary(TOKEN))
                .isInstanceOf(ShareException.class)
                .extracting("errorCode")
                .isEqualTo(ErrorCode.SHARE_ITINERARY_NOT_FOUND);
    }
}
