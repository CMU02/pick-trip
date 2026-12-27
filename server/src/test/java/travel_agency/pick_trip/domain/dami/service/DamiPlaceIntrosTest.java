package travel_agency.pick_trip.domain.dami.service;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;
import travel_agency.pick_trip.domain.content.entity.TravelContent;

class DamiPlaceIntrosTest {

    private static TravelContent content(String id, String summary) {
        return TravelContent.builder().sourceContentId(id).title("장소" + id).summary(summary).build();
    }

    @Test
    @DisplayName("써 둔 문장이 있으면 소개글보다 먼저 쓴다.")
    void of_prefersPreparedIntro() {
        // given
        DamiPlaceIntros intros = DamiPlaceIntros.fromLines(List.of("# 설명", "", "1\t희방폭포\t높이 28m 폭포예요."));

        // when & then
        assertThat(intros.of(content("1", "소개글이다."))).isEqualTo("높이 28m 폭포예요.");
    }

    @Test
    @DisplayName("써 둔 문장이 없으면 소개글을 문장 끝에서 60자까지 자르고, 소개글도 없으면 빈 문자열이다.")
    void of_fallsBackToSummary() {
        // given
        DamiPlaceIntros intros = DamiPlaceIntros.fromLines(List.of());

        // when & then
        assertThat(intros.of(content("1", "첫 문장이다. " + "긴 글".repeat(30)))).isEqualTo("첫 문장이다.");
        assertThat(intros.of(content("1", "가".repeat(100)))).hasSize(60).endsWith("…");
        assertThat(intros.of(content("1", null))).isEmpty();
    }

    @Test
    @DisplayName("칸 수가 틀리거나 빈 칸이 있는 행은 건너뛴다.")
    void malformedRowsSkipped() {
        // given
        DamiPlaceIntros intros = DamiPlaceIntros.fromLines(List.of("1\t이름만", "2\t이름\t ", "\t이름\t문장", "3\t이름\t문장이에요."));

        // when & then
        assertThat(intros.of(content("1", null))).isEmpty();
        assertThat(intros.of(content("2", null))).isEmpty();
        assertThat(intros.of(content("3", null))).isEqualTo("문장이에요.");
    }

    @Test
    @DisplayName("저장된 문장은 장소마다 하나이고, 40자 이내의 해요체 한 문장이다.")
    void resource_followsWritingRules() throws IOException {
        // given
        List<String[]> rows = new ClassPathResource(DamiPlaceIntros.RESOURCE)
                .getContentAsString(StandardCharsets.UTF_8).lines()
                .filter(line -> !line.startsWith("#")).map(line -> line.split("\t", -1)).toList();

        // then
        assertThat(rows).isNotEmpty().allSatisfy(row -> {
            assertThat(row).hasSize(3);
            assertThat(row[0]).matches("\\d+");
            assertThat(row[2]).matches("[^\\s.!?][^.!?]*(\\.\\d[^.!?]*)*요\\.").hasSizeLessThanOrEqualTo(40);
        });
        assertThat(rows).extracting(row -> row[0]).doesNotHaveDuplicates();
        assertThat(new DamiPlaceIntros().of(content(rows.getFirst()[0], null))).isEqualTo(rows.getFirst()[2]);
    }
}
