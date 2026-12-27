package travel_agency.pick_trip.domain.content.repository;

import travel_agency.pick_trip.domain.content.entity.ImageSource;
import travel_agency.pick_trip.domain.content.entity.ContentImage;
import java.util.Map;
import java.util.HashMap;
import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.PageRequest;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.boot.jdbc.test.autoconfigure.AutoConfigureTestDatabase;
import org.springframework.boot.jpa.test.autoconfigure.TestEntityManager;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.testcontainers.containers.MySQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import travel_agency.pick_trip.domain.content.entity.ContentCategory;
import travel_agency.pick_trip.domain.content.entity.DataStatus;
import travel_agency.pick_trip.domain.content.entity.TravelContent;
import travel_agency.pick_trip.domain.content.repository.projection.NearbyContentProjection;
import travel_agency.pick_trip.domain.content.repository.projection.RegionContentProjection;
import travel_agency.pick_trip.domain.region.Region;

/**
 * 실제 MySQL 로 {@code findNearby} 의 Haversine 거리 계산·반경 필터·정렬·제외 조건을 검증한다.
 * MySQL 삼각함수에 의존하므로 H2 로는 대체할 수 없다.
 */
@DataJpaTest
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@Testcontainers
class TravelContentRepositoryTest {

    @Container
    @ServiceConnection
    static final MySQLContainer<?> MYSQL = new MySQLContainer<>("mysql:8.4");

    @Autowired
    private TravelContentRepository travelContentRepository;

    @Autowired
    private TestEntityManager entityManager;

    // 기준 좌표: 위도 0.01도 ≈ 약 1.11km
    private static final double ORIGIN_LAT = 35.00;
    private static final double ORIGIN_LNG = 127.50;

    @Test
    @DisplayName("반경 안의 콘텐츠를 거리 오름차순으로 반환한다")
    void findNearby_returnsContentsWithinRadiusOrderedByDistance() {
        // given
        persist("origin", ORIGIN_LAT, ORIGIN_LNG, DataStatus.ACTIVE);
        persist("near", ORIGIN_LAT + 0.01, ORIGIN_LNG, DataStatus.ACTIVE);   // ≈ 1.1km
        persist("mid", ORIGIN_LAT + 0.03, ORIGIN_LNG, DataStatus.ACTIVE);    // ≈ 3.3km
        persist("far", ORIGIN_LAT + 0.30, ORIGIN_LNG, DataStatus.ACTIVE);    // ≈ 33km
        entityManager.flush();
        entityManager.clear();

        // when
        List<NearbyContentProjection> result =
                travelContentRepository.findNearby("origin", ORIGIN_LAT, ORIGIN_LNG, 10.0, 10);

        // then
        assertThat(result).extracting(NearbyContentProjection::getSourceContentId)
                .containsExactly("near", "mid");
        assertThat(result.get(0).getDistanceKm()).isLessThan(result.get(1).getDistanceKm());
        assertThat(result.get(0).getDistanceKm()).isBetween(1.0, 1.3);
    }

    @Test
    @DisplayName("기준 콘텐츠 자신·INACTIVE·좌표 없음·(0, 0) 콘텐츠는 제외한다")
    void findNearby_excludesOriginInactiveAndMissingCoordinates() {
        // given
        persist("origin", ORIGIN_LAT, ORIGIN_LNG, DataStatus.ACTIVE);
        persist("inactive", ORIGIN_LAT + 0.01, ORIGIN_LNG, DataStatus.INACTIVE);
        persist("noCoord", null, null, DataStatus.ACTIVE);
        persist("nullIsland", 0.0, 0.0, DataStatus.ACTIVE);
        persist("valid", ORIGIN_LAT + 0.01, ORIGIN_LNG, DataStatus.ACTIVE);
        entityManager.flush();
        entityManager.clear();

        // when
        List<NearbyContentProjection> result =
                travelContentRepository.findNearby("origin", ORIGIN_LAT, ORIGIN_LNG, 10.0, 10);

        // then
        assertThat(result).extracting(NearbyContentProjection::getSourceContentId)
                .containsExactly("valid");
    }

    @Test
    @DisplayName("size 만큼만 가장 가까운 순서로 잘라 반환한다")
    void findNearby_limitsToSize() {
        // given
        persist("origin", ORIGIN_LAT, ORIGIN_LNG, DataStatus.ACTIVE);
        persist("d1", ORIGIN_LAT + 0.01, ORIGIN_LNG, DataStatus.ACTIVE);
        persist("d2", ORIGIN_LAT + 0.02, ORIGIN_LNG, DataStatus.ACTIVE);
        persist("d3", ORIGIN_LAT + 0.03, ORIGIN_LNG, DataStatus.ACTIVE);
        entityManager.flush();
        entityManager.clear();

        // when
        List<NearbyContentProjection> result =
                travelContentRepository.findNearby("origin", ORIGIN_LAT, ORIGIN_LNG, 10.0, 2);

        // then
        assertThat(result).extracting(NearbyContentProjection::getSourceContentId)
                .containsExactly("d1", "d2");
    }

    @Test
    @DisplayName("지역 후보 조회는 바구니에 담긴 콘텐츠와 비활성 콘텐츠를 제외한다")
    void findRegionCandidates_excludesBasketAndInactive() {
        // given
        persist("a1", ORIGIN_LAT, ORIGIN_LNG, DataStatus.ACTIVE);
        persist("a2", ORIGIN_LAT, ORIGIN_LNG, DataStatus.ACTIVE);
        persist("a3", ORIGIN_LAT, ORIGIN_LNG, DataStatus.INACTIVE);
        entityManager.flush();
        entityManager.clear();

        // when
        List<RegionContentProjection> result = travelContentRepository.findRegionCandidates(
                Region.HADONG, DataStatus.ACTIVE, List.of("a1"), PageRequest.of(0, 10));

        // then
        assertThat(result).extracting(RegionContentProjection::contentId).containsExactly("a2");
        assertThat(result.get(0).title()).isEqualTo("장소 a2");
        assertThat(result.get(0).contentTypeId()).isEqualTo("12");
    }

    @Test
    @DisplayName("지역 후보 조회는 Pageable 크기만큼만 잘라 반환한다")
    void findRegionCandidates_limitsToPageSize() {
        // given
        persist("b1", ORIGIN_LAT, ORIGIN_LNG, DataStatus.ACTIVE);
        persist("b2", ORIGIN_LAT, ORIGIN_LNG, DataStatus.ACTIVE);
        persist("b3", ORIGIN_LAT, ORIGIN_LNG, DataStatus.ACTIVE);
        entityManager.flush();
        entityManager.clear();

        // when
        List<RegionContentProjection> result = travelContentRepository.findRegionCandidates(
                Region.HADONG, DataStatus.ACTIVE, List.of("없는-id"), PageRequest.of(0, 2));

        // then
        assertThat(result).extracting(RegionContentProjection::contentId).containsExactly("b1", "b2");
    }

    @Test
    @DisplayName("지도 범위(경계 포함) 안의 ACTIVE 콘텐츠만 지역과 상관없이 찾는다")
    void findInBounds_returnsActiveContentsInsideMap() {
        // given
        persist("inside", ORIGIN_LAT, ORIGIN_LNG, DataStatus.ACTIVE);
        persist("edge", ORIGIN_LAT + 0.1, ORIGIN_LNG + 0.1, DataStatus.ACTIVE);
        persist("north", ORIGIN_LAT + 0.2, ORIGIN_LNG, DataStatus.ACTIVE);
        persist("east", ORIGIN_LAT, ORIGIN_LNG + 0.2, DataStatus.ACTIVE);
        persist("inactive", ORIGIN_LAT, ORIGIN_LNG, DataStatus.INACTIVE);
        persist("noCoord", null, null, DataStatus.ACTIVE);
        entityManager.persist(TravelContent.builder().sourceContentId("otherRegion").title("다른 지역")
                .region(Region.YEONGJU).latitude(ORIGIN_LAT).longitude(ORIGIN_LNG).build());
        entityManager.flush();
        entityManager.clear();

        // when
        List<TravelContent> result = travelContentRepository.findByDataStatusAndLatitudeBetweenAndLongitudeBetween(
                DataStatus.ACTIVE, ORIGIN_LAT - 0.1, ORIGIN_LAT + 0.1, ORIGIN_LNG - 0.1, ORIGIN_LNG + 0.1);

        // then
        assertThat(result).extracting(TravelContent::getSourceContentId)
                .containsExactlyInAnyOrder("inside", "edge", "otherRegion");
    }

    private void persist(String id, Double latitude, Double longitude, DataStatus dataStatus) {
        entityManager.persist(TravelContent.builder()
                .sourceContentId(id)
                .contentTypeId("12")
                .title("장소 " + id)
                .region(Region.HADONG)
                .category(ContentCategory.CULTURE)
                .summary("요약 " + id)
                .address("경상남도 하동군")
                .latitude(latitude)
                .longitude(longitude)
                .firstImage("https://example.com/" + id + ".jpg")
                .dataStatus(dataStatus)
                .build());
    }

    @Test
    @DisplayName("대표 사진이 비면 TourAPI 상세 사진을 갤러리 사진보다 앞세워 대신 쓴다")
    void representativeImageFallsBackToDetailImage() {
        // given
        persist("origin", ORIGIN_LAT, ORIGIN_LNG, DataStatus.ACTIVE);
        TravelContent filled = photoless("filled", "");
        filled.addImage(image(ImageSource.PHOTO_GALLERY, "https://img/gallery.jpg"));
        filled.addImage(image(ImageSource.TOUR_API, "http://tong.visitkorea.or.kr/detail.jpg"));
        TravelContent own = photoless("own", "https://img/own.jpg");
        own.addImage(image(ImageSource.TOUR_API, "https://img/other.jpg"));
        entityManager.persist(filled);
        entityManager.persist(own);
        entityManager.persist(photoless("none", null));
        entityManager.flush();
        entityManager.clear();

        // when
        Map<String, String> loaded = new HashMap<>();
        travelContentRepository.findAllById(List.of("filled", "own", "none"))
                .forEach(c -> loaded.put(c.getSourceContentId(), c.getRepresentativeImage()));
        Map<String, String> nearby = new HashMap<>();
        travelContentRepository.findNearby("origin", ORIGIN_LAT, ORIGIN_LNG, 10.0, 10)
                .forEach(p -> nearby.put(p.getSourceContentId(), p.getFirstImage()));

        Map<String, String> projected = new HashMap<>();
        travelContentRepository.findRepresentativeImages(List.of("filled", "own", "none"))
                .forEach(p -> projected.put(p.contentId(), p.imageUrl()));

        // then
        assertThat(projected).containsExactlyInAnyOrderEntriesOf(loaded);
        assertThat(loaded).containsEntry("filled", "https://tong.visitkorea.or.kr/detail.jpg")
                .containsEntry("own", "https://img/own.jpg")
                .containsEntry("none", null);
        assertThat(nearby).containsExactlyInAnyOrderEntriesOf(loaded);
    }

    private TravelContent photoless(String contentId, String firstImage) {
        return TravelContent.builder()
                .sourceContentId(contentId)
                .contentTypeId("12")
                .title(contentId)
                .region(Region.HADONG)
                .latitude(ORIGIN_LAT + 0.01)
                .longitude(ORIGIN_LNG)
                .firstImage(firstImage)
                .dataStatus(DataStatus.ACTIVE)
                .build();
    }

    private ContentImage image(ImageSource source, String url) {
        return ContentImage.builder().source(source).imageUrl(url).build();
    }
}
