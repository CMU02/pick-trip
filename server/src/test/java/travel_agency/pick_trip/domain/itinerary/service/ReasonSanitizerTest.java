package travel_agency.pick_trip.domain.itinerary.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertTimeoutPreemptively;

import java.time.Duration;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

@DisplayName("ReasonSanitizer")
class ReasonSanitizerTest {

    @Nested
    @DisplayName("contentId·숫자 ID 제거")
    class RemoveIds {

        @Test
        @DisplayName("괄호로 감싼 contentId 표기를 제거한다")
        void removesLabeledContentId() {
            // given
            String reason = "쌍계사는 (contentId=773075) 근처라 함께 배치했습니다.";

            // when
            String result = ReasonSanitizer.sanitize(reason);

            // then
            assertThat(result)
                    .doesNotContainIgnoringCase("contentId")
                    .doesNotContain("773075")
                    .contains("쌍계사");
        }

        @Test
        @DisplayName("장소명 뒤에 붙은 괄호 숫자 ID를 제거하고 이름은 남긴다")
        void removesNameAdjacentNumericId() {
            // given
            String reason = "인근 슬로시티(773075)와 동선상 가까워 묶었습니다.";

            // when
            String result = ReasonSanitizer.sanitize(reason);

            // then
            assertThat(result).doesNotContain("773075").contains("슬로시티");
        }

        @Test
        @DisplayName("괄호 안 짧은 숫자(일차·시각 등)는 보존한다")
        void keepsShortParentheticalNumbers() {
            // given
            String reason = "오전 10시에 도착하도록 (2일차) 첫 일정으로 배치했습니다.";

            // when
            String result = ReasonSanitizer.sanitize(reason);

            // then
            assertThat(result).isEqualTo(reason);
        }
    }

    @Nested
    @DisplayName("괄호 없는 contentId 주변 띄어쓰기")
    class SpacingAroundId {

        @ParameterizedTest
        @CsvSource(delimiter = '|', value = {
                "쌍계사 contentId=773075 근처 | 쌍계사 근처",
                "쌍계사 contentId=773075입니다. | 쌍계사입니다.",
                "쌍계사 contentId=773075! | 쌍계사!",
                "쌍계사(contentId=773075) 근처 | 쌍계사 근처",
                "（쌍계사 contentId=773075）） | （쌍계사）"
        })
        @DisplayName("뒤에 조사·문장부호가 오면 붙이고, 다음 낱말과는 띄운다")
        void keepsNaturalSpacing(String reason, String expected) {
            assertThat(ReasonSanitizer.sanitize(reason)).isEqualTo(expected);
        }
    }

    @Nested
    @DisplayName("길이 제한")
    class Truncate {

        @Test
        @DisplayName("500자까지는 그대로 두고 넘으면 500자로 자른다")
        void cutsAtLimit() {
            assertThat(ReasonSanitizer.truncate("가".repeat(500))).hasSize(500);
            assertThat(ReasonSanitizer.truncate("가".repeat(501))).isEqualTo("가".repeat(500));
            assertThat(ReasonSanitizer.truncate(null)).isNull();
        }

        @Test
        @DisplayName("경계에 걸린 이모지는 반으로 자르지 않는다")
        void keepsSurrogatePairWhole() {
            assertThat(ReasonSanitizer.truncate("가".repeat(499) + "🌊")).isEqualTo("가".repeat(499));
        }
    }

    @Nested
    @DisplayName("enum 코드 → 한국어 라벨 치환")
    class ReplaceEnumCodes {

        @Test
        @DisplayName("동행 조건 enum name 을 라벨로 바꾼다")
        void replacesUnderscoreCode() {
            // given
            String reason = "LESS_WALKING 조건을 고려해 도보 이동이 짧은 곳으로 배치했습니다.";

            // when
            String result = ReasonSanitizer.sanitize(reason);

            // then
            assertThat(result).contains("걷기 적게").doesNotContain("LESS_WALKING");
        }

        @Test
        @DisplayName("공백으로 풀어 쓴 enum 코드도 라벨로 바꾼다")
        void replacesSpacedCode() {
            // given
            String reason = "less walking 을 고려해 오전에 배치했습니다.";

            // when
            String result = ReasonSanitizer.sanitize(reason);

            // then
            assertThat(result).contains("걷기 적게").doesNotContainIgnoringCase("less walking");
        }

        @Test
        @DisplayName("우선순위 enum name 을 라벨로 바꾼다")
        void replacesPriorityCode() {
            // given
            String reason = "MUST_VISIT 장소라서 첫날 오전에 우선 배치했습니다.";

            // when
            String result = ReasonSanitizer.sanitize(reason);

            // then
            assertThat(result).contains("꼭 가기").doesNotContain("MUST_VISIT");
        }
    }

    @Nested
    @DisplayName("정상 문구")
    class CleanText {

        @Test
        @DisplayName("내부 값이 없는 한국어 문장은 그대로 둔다")
        void keepsCleanSentence() {
            // given
            String reason = "축제 운영시간이 오전 10시부터라서 1일차 오전에 배치했습니다.";

            // when
            String result = ReasonSanitizer.sanitize(reason);

            // then
            assertThat(result).isEqualTo(reason);
        }

        @Test
        @DisplayName("제거 후 남은 이중 공백을 정리한다")
        void collapsesWhitespaceAfterRemoval() {
            // given
            String reason = "쌍계사 (contentId=773075) 근처";

            // when
            String result = ReasonSanitizer.sanitize(reason);

            // then
            assertThat(result).isEqualTo("쌍계사 근처");
        }

        @Test
        @DisplayName("공백이 아주 길어도 곧바로 끝난다")
        void finishesQuicklyOnLongWhitespace() {
            // given
            String spaces = " ".repeat(50_000);
            String reason = "쌍계사" + spaces + "contentId" + spaces + "근처";

            // when
            String result = assertTimeoutPreemptively(
                    Duration.ofSeconds(2), () -> ReasonSanitizer.sanitize(reason));

            // then
            assertThat(result).isEqualTo("쌍계사 contentId 근처");
        }

        @Test
        @DisplayName("빈 괄호를 지운 자리에 공백이 길게 이어져도 곧바로 끝난다")
        void finishesQuicklyOnWhitespaceLeftByEmptyParentheses() {
            // given
            String reason = "쌍계사 " + "() ".repeat(50_000) + "근처";

            // when
            String result = assertTimeoutPreemptively(
                    Duration.ofSeconds(2), () -> ReasonSanitizer.sanitize(reason));

            // then
            assertThat(result).startsWith("쌍계사").endsWith("근처").doesNotContain("(");
        }

        @Test
        @DisplayName("null·빈 문자열은 그대로 반환한다")
        void passesThroughNullAndBlank() {
            assertThat(ReasonSanitizer.sanitize(null)).isNull();
            assertThat(ReasonSanitizer.sanitize("  ")).isEqualTo("  ");
        }
    }

    @Nested
    @DisplayName("배치를 단정하는 문장 제거")
    class StripPlacement {

        @ParameterizedTest
        @ValueSource(strings = {
                "1일차 오후에 배치했습니다.",
                "1일차 오전 첫 일정으로 배치했습니다.",
                "점심 식사 장소로 3일차 낮에 배치했습니다.",
                "3 일차에 어울립니다.",
                "첫째 날에 둘러보기 좋습니다.",
                "둘째 날 코스로 골랐습니다.",
                "마지막 날에 들르기 좋습니다.",
                "첫날에 어울리는 곳입니다.",
                "오전에 배치했습니다.",
                "동선상 인접해 오후에 배치했습니다.",
                "점심 시간에 맞춰 식당을 배치했습니다.",
                "저녁으로 일정을 배치했습니다.",
                "오전 10시에 방문하도록 배치했습니다.",
                "첫 일정으로 배치했습니다.",
                "두 번째로 방문합니다.",
                "마지막 코스로 넣었습니다.",
                "오후로 배치했습니다.",
                "오전 시간대로 배치했습니다.",
                "오전 10시 30분에 배치했습니다.",
                "14:00에 배치했습니다.",
                "오후 코스로 배치했습니다.",
                "오전 운영시간에 맞춰 배치했습니다.",
                "오전에 방문합니다.",
                "두 번째로 쌍계사를 방문합니다.",
                "첫 일정으로 가볍게 방문합니다.",
                "첫 번째 일정에 배치했습니다.",
                "첫 방문지로 배치했습니다.",
                "마지막 일정으로 잡았습니다.",
                "이동이 짧도록 먼저 배치했습니다.",
                "쌍계사와 가까워 같은 날 둘러보기 좋습니다."
        })
        @DisplayName("일차·시간대·순서를 단정하면 비운다")
        void blanksPlacementClaim(String reason) {
            assertThat(ReasonSanitizer.stripPlacement(reason)).isEmpty();
        }

        @ParameterizedTest
        @ValueSource(strings = {
                "점심 식사로 좋은 곳입니다.",
                "저녁 노을 명소로 이름난 곳입니다.",
                "오전 10시부터 체험을 운영합니다.",
                "마지막 주막으로 알려진 곳입니다.",
                "2일 전 예약이 필요한 체험입니다.",
                "국내에서 두 번째로 큰 규모라 둘러볼 만합니다.",
                "국내에서 두 번째로 큰 절이라 방문할 만합니다.",
                "저녁에 노을이 아름다워 일정에 넣었습니다.",
                "밤에 야경이 뛰어나 코스에 넣었습니다.",
                "오전 10시에 문을 여는 곳이라 꼭 가기 일정에 넣었습니다.",
                "오전에 방문하면 한적합니다.",
                "아이와 함께 걷기에 부담이 적습니다."
        })
        @DisplayName("장소의 특징을 말하는 문장은 그대로 둔다")
        void keepsPlaceDescription(String reason) {
            assertThat(ReasonSanitizer.stripPlacement(reason)).isEqualTo(reason);
        }

        @Test
        @DisplayName("여러 문장이면 배치를 단정한 문장만 뺀다")
        void dropsOnlyClaimingSentence() {
            // given
            String reason = "섬진강이 내려다보이는 곳입니다. 2일차 오전에 배치했습니다. 걷기 적게 조건에 맞습니다.";

            // when
            String result = ReasonSanitizer.stripPlacement(reason);

            // then
            assertThat(result).isEqualTo("섬진강이 내려다보이는 곳입니다. 걷기 적게 조건에 맞습니다.");
        }

        @Test
        @DisplayName("null 은 그대로 반환한다")
        void passesThroughNull() {
            assertThat(ReasonSanitizer.stripPlacement(null)).isNull();
        }
    }
}
