package travel_agency.pick_trip.domain.content.service;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.Map;
import java.util.Set;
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
import travel_agency.pick_trip.domain.content.entity.ContentCategory;
import travel_agency.pick_trip.domain.content.entity.ContentDetail;
import travel_agency.pick_trip.domain.content.entity.DataStatus;
import travel_agency.pick_trip.domain.content.entity.FamilyTag;
import travel_agency.pick_trip.domain.content.entity.IndoorOutdoor;
import travel_agency.pick_trip.domain.content.entity.TravelContent;
import travel_agency.pick_trip.domain.content.entity.WalkingLevel;
import travel_agency.pick_trip.domain.region.Region;

@DataJpaTest
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@Testcontainers
@Import({ContentTraitService.class, ContentTraitOverrides.class})
class ContentTraitServiceFindTest {

    @Container
    @ServiceConnection
    static final MySQLContainer<?> MYSQL = new MySQLContainer<>("mysql:8.4");

    @Autowired
    private ContentTraitService service;

    @Autowired
    private TestEntityManager entityManager;

    @Test
    @DisplayName("저장된 ID의 검수 값을 한 번에 조회한다")
    void returnsTraitsForStoredIds() {
        // given
        persist("a", true);
        persist("b", false);
        entityManager.flush();
        entityManager.clear();

        // when
        Map<String, ContentTraits> result = service.findTraits(List.of("a", "b"));

        // then
        assertThat(result).containsOnlyKeys("a", "b");
        assertThat(result.get("a").familyTags()).containsExactlyInAnyOrder(FamilyTag.STROLLER_OK, FamilyTag.PARKING);
        assertThat(result.get("a").walkingLevel()).isEqualTo(WalkingLevel.EASY);
        assertThat(result.get("a").indoorOutdoor()).isEqualTo(IndoorOutdoor.MIXED);
        assertThat(result.get("b").familyTags()).isEmpty();
    }

    @Test
    @DisplayName("DB에 없는 ID는 결과에서 빠진다")
    void omitsUnknownIds() {
        // given
        persist("a", true);
        entityManager.flush();
        entityManager.clear();

        // when
        Map<String, ContentTraits> result = service.findTraits(List.of("a", "none"));

        // then
        assertThat(result).containsOnlyKeys("a");
    }

    @Test
    @DisplayName("빈 입력은 빈 맵을 반환한다")
    void emptyInputReturnsEmptyMap() {
        // when & then
        assertThat(service.findTraits(Set.of())).isEmpty();
    }

    @Test
    @DisplayName("검수 값이 한 번도 적용되지 않은 상세는 결과에서 빠진다")
    void omitsDetailsWithoutTraits() {
        // given
        persist("a", true);
        TravelContent untouched = TravelContent.builder()
                .sourceContentId("raw")
                .contentTypeId("12")
                .title("미적용 장소")
                .region(Region.HADONG)
                .category(ContentCategory.CULTURE)
                .dataStatus(DataStatus.ACTIVE)
                .build();
        untouched.assignDetail(ContentDetail.builder().build());
        entityManager.persist(untouched);
        entityManager.flush();
        entityManager.clear();

        // when
        Map<String, ContentTraits> result = service.findTraits(List.of("a", "raw"));

        // then
        assertThat(result).containsOnlyKeys("a");
    }

    @Test
    @DisplayName("null 입력은 빈 맵을 반환한다")
    void nullInputReturnsEmptyMap() {
        // when & then
        assertThat(service.findTraits(null)).isEmpty();
    }

    private void persist(String id, boolean withTags) {
        TravelContent content = TravelContent.builder()
                .sourceContentId(id)
                .contentTypeId("12")
                .title("장소 " + id)
                .region(Region.HADONG)
                .category(ContentCategory.CULTURE)
                .dataStatus(DataStatus.ACTIVE)
                .build();
        ContentDetail detail = ContentDetail.builder().build();
        content.assignDetail(detail);
        detail.updateTraits(WalkingLevel.EASY, IndoorOutdoor.MIXED,
                withTags ? Set.of(FamilyTag.STROLLER_OK, FamilyTag.PARKING) : Set.of(), null);
        entityManager.persist(content);
    }
}
