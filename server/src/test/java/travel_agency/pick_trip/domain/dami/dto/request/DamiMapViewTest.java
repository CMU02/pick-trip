package travel_agency.pick_trip.domain.dami.dto.request;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.stream.Stream;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import travel_agency.pick_trip.domain.recommendation.service.MapBounds;

class DamiMapViewTest {

    @Test
    @DisplayName("올바른 범위는 그대로 바꾸고, 위도 ±90·경도 ±180 경계도 받는다.")
    void validView_toBounds() {
        assertThat(new DamiMapView(35.0, 127.6, 35.2, 127.8).toBounds()).contains(new MapBounds(35.0, 127.6, 35.2, 127.8));
        assertThat(new DamiMapView(-90.0, -180.0, 90.0, 180.0).toBounds()).isPresent();
    }

    static Stream<DamiMapView> unusable() {
        return Stream.of(
                new DamiMapView(null, null, null, null),
                new DamiMapView(null, 127.6, 35.2, 127.8),
                new DamiMapView(35.0, null, 35.2, 127.8),
                new DamiMapView(35.0, 127.6, null, 127.8),
                new DamiMapView(35.0, 127.6, 35.2, null),
                new DamiMapView(Double.NaN, 127.6, 35.2, 127.8),
                new DamiMapView(35.0, 127.6, 35.2, Double.NaN),
                new DamiMapView(35.0, Double.NEGATIVE_INFINITY, 35.2, 127.8),
                new DamiMapView(35.0, 127.6, Double.POSITIVE_INFINITY, 127.8),
                new DamiMapView(-90.1, 127.6, 35.2, 127.8),
                new DamiMapView(35.0, 127.6, 35.2, 180.1),
                new DamiMapView(35.2, 127.6, 35.0, 127.8),
                new DamiMapView(35.0, 127.8, 35.2, 127.6),
                new DamiMapView(35.0, 127.6, 35.0, 127.8),
                new DamiMapView(35.0, 127.6, 35.2, 127.6));
    }

    @ParameterizedTest
    @MethodSource("unusable")
    @DisplayName("null·비유한·범위 밖·뒤집히거나 넓이가 없는 범위는 없는 것으로 본다.")
    void unusableView_empty(DamiMapView view) {
        assertThat(view.toBounds()).isEmpty();
    }
}
