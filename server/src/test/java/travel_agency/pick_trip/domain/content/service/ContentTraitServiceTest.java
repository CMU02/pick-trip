package travel_agency.pick_trip.domain.content.service;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import travel_agency.pick_trip.domain.content.entity.ContentDetail;
import travel_agency.pick_trip.domain.content.entity.FamilyTag;
import travel_agency.pick_trip.domain.content.entity.IndoorOutdoor;
import travel_agency.pick_trip.domain.content.entity.TravelContent;
import travel_agency.pick_trip.domain.content.entity.WalkingLevel;
import travel_agency.pick_trip.domain.content.repository.ContentDetailRepository;

class ContentTraitServiceTest {

    private static final String HEADER = "contentId,walkingLevel,indoorOutdoor,familyTags,note";

    private ContentTraitService service(String... rows) {
        List<String> lines = new java.util.ArrayList<>();
        lines.add(HEADER);
        lines.addAll(List.of(rows));
        return new ContentTraitService(ContentTraitOverrides.fromLines(lines),
                Mockito.mock(ContentDetailRepository.class));
    }

    private TravelContent content(String id, String type, ContentDetail detail) {
        TravelContent content = TravelContent.builder()
                .sourceContentId(id).contentTypeId(type).title("테스트").build();
        if (detail != null) {
            content.assignDetail(detail);
        }
        return content;
    }

    @Test
    @DisplayName("보정이 없으면 규칙 값을 적용하고 검수 시각은 비운다.")
    void appliesRuleValuesWithoutOverride() {
        // given
        TravelContent content = content("1", "39", ContentDetail.builder().build());

        // when
        service().applyTraits(content, null, null);

        // then
        ContentDetail detail = content.getDetail();
        assertThat(detail.getIndoorOutdoor()).isEqualTo(IndoorOutdoor.INDOOR);
        assertThat(detail.getWalkingLevel()).isEqualTo(WalkingLevel.EASY);
        assertThat(detail.getDataVerifiedAt()).isNull();
    }

    @Test
    @DisplayName("상세가 없으면 새로 만들어 값을 채운다.")
    void createsDetailWhenMissing() {
        // given
        TravelContent content = content("1", "39", null);

        // when
        service().applyTraits(content, null, null);

        // then
        assertThat(content.getDetail()).isNotNull();
        assertThat(content.getDetail().getWalkingLevel()).isEqualTo(WalkingLevel.EASY);
    }

    @Test
    @DisplayName("보정은 값이 있는 필드만 덮어쓴다.")
    void overrideWinsPerField() {
        // given
        TravelContent content = content("1", "39", ContentDetail.builder().build());

        // when
        service("1,HARD,,,").applyTraits(content, null, null);

        // then
        ContentDetail detail = content.getDetail();
        assertThat(detail.getWalkingLevel()).isEqualTo(WalkingLevel.HARD);
        assertThat(detail.getIndoorOutdoor()).isEqualTo(IndoorOutdoor.INDOOR);
        assertThat(detail.getDataVerifiedAt()).isNotNull();
    }

    @Test
    @DisplayName("보정으로 걷기 난이도가 바뀌면 어르신 태그도 그에 맞춘다.")
    void seniorTagFollowsOverriddenWalkingLevel() {
        // given
        ContentDetail detail = ContentDetail.builder().parking("가능").build();
        TravelContent content = content("1", "39", detail);

        // when
        service().applyTraits(content, null, null);
        assertThat(detail.getFamilyTags()).contains(FamilyTag.SENIOR_FRIENDLY.name());
        service("1,HARD,,,").applyTraits(content, null, null);

        // then
        assertThat(detail.getFamilyTags())
                .contains(FamilyTag.PARKING.name())
                .doesNotContain(FamilyTag.SENIOR_FRIENDLY.name());
    }

    @Test
    @DisplayName("이미 아이 동반 태그가 저장된 긴 도보 코스도 다시 적용하면 태그가 빠진다.")
    void reapplyRemovesKidTagFromLongWalkingCourse() {
        // given
        ContentDetail detail = ContentDetail.builder().build();
        detail.updateTraits(WalkingLevel.MODERATE, IndoorOutdoor.OUTDOOR, Set.of(FamilyTag.KID_FRIENDLY), null);
        TravelContent content = walkingCourse(detail);

        // when
        service().applyTraits(content, "EX", null);

        // then
        assertThat(detail.getWalkingLevel()).isEqualTo(WalkingLevel.HARD);
        assertThat(detail.getFamilyTags()).isEmpty();
    }

    @Test
    @DisplayName("긴 도보 코스라도 보정한 걷기 난이도와 태그가 규칙보다 우선한다.")
    void overrideWinsOverWalkingCourseRule() {
        // given
        ContentDetail byLevel = ContentDetail.builder().build();
        ContentDetail byTags = ContentDetail.builder().build();

        // when
        service("1019307,EASY,,,").applyTraits(walkingCourse(byLevel), "EX", null);
        service("1019307,,,KID_FRIENDLY,").applyTraits(walkingCourse(byTags), "EX", null);

        // then
        assertThat(byLevel.getWalkingLevel()).isEqualTo(WalkingLevel.EASY);
        assertThat(byLevel.getFamilyTags()).containsExactly(FamilyTag.KID_FRIENDLY.name());
        assertThat(byTags.getWalkingLevel()).isEqualTo(WalkingLevel.HARD);
        assertThat(byTags.getFamilyTags()).containsExactly(FamilyTag.KID_FRIENDLY.name());
    }

    private static TravelContent walkingCourse(ContentDetail detail) {
        TravelContent content = TravelContent.builder().sourceContentId("1019307").contentTypeId("28")
                .title("[하동 박경리 토지길 1코스] 섬진강 평사리공원~화개장터").build();
        content.assignDetail(detail);
        return content;
    }

    @Test
    @DisplayName("다시 적용해도 최초 검수 시각을 유지한다.")
    void keepsFirstVerifiedAt() {
        // given
        TravelContent content = content("1", "39", ContentDetail.builder().build());
        ContentTraitService service = service("1,HARD,,,");

        // when
        service.applyTraits(content, null, null);
        var first = content.getDetail().getDataVerifiedAt();
        service.applyTraits(content, null, null);

        // then
        assertThat(content.getDetail().getDataVerifiedAt()).isEqualTo(first);
    }

    @Test
    @DisplayName("보정이 사라지면 검수 시각을 비운다.")
    void clearsVerifiedAtWhenOverrideRemoved() {
        // given
        TravelContent content = content("1", "39", ContentDetail.builder().build());
        service("1,HARD,,,").applyTraits(content, null, null);

        // when
        service().applyTraits(content, null, null);

        // then
        assertThat(content.getDetail().getDataVerifiedAt()).isNull();
    }

    @Test
    @DisplayName("빈 입력은 저장소를 조회하지 않고 빈 맵을 반환한다.")
    void findTraitsSkipsRepositoryForEmptyInput() {
        // given
        ContentDetailRepository repository = Mockito.mock(ContentDetailRepository.class);
        ContentTraitService service = new ContentTraitService(
                ContentTraitOverrides.fromLines(List.of(HEADER)), repository);

        // when & then
        assertThat(service.findTraits(List.of())).isEmpty();
        assertThat(service.findTraits(null)).isEmpty();
        Mockito.verifyNoInteractions(repository);
    }

    @Test
    @DisplayName("검수 값이 적용되지 않은 상세는 조회 결과에서 빠진다.")
    void findTraitsOmitsDetailsWithoutTraits() {
        // given
        ContentDetailRepository repository = Mockito.mock(ContentDetailRepository.class);
        Mockito.when(repository.findAllById(List.of("raw"))).thenReturn(List.of(ContentDetail.builder().build()));
        ContentTraitService service = new ContentTraitService(
                ContentTraitOverrides.fromLines(List.of(HEADER)), repository);

        // when & then
        assertThat(service.findTraits(List.of("raw"))).isEmpty();
    }
}
