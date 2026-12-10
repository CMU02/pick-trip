package travel_agency.pick_trip.domain.content.service;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

@DisplayName("DetailCallBudget")
class DetailCallBudgetTest {

    @Test
    @DisplayName("exhaust 후에는 남은 호출이 0이고 더 차감할 수 없다")
    void exhaustSetsRemainingToZero() {
        // given
        DetailCallBudget budget = new DetailCallBudget(600);

        // when
        budget.exhaust();

        // then
        assertThat(budget.remaining()).isZero();
        assertThat(budget.tryConsume(1)).isFalse();
    }
}
