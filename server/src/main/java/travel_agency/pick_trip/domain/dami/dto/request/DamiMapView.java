package travel_agency.pick_trip.domain.dami.dto.request;

import java.util.Optional;
import tools.jackson.core.JsonParser;
import tools.jackson.databind.DeserializationContext;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ValueDeserializer;
import tools.jackson.databind.annotation.JsonDeserialize;
import travel_agency.pick_trip.domain.recommendation.service.MapBounds;

/** 앱이 지금 보여 주는 지도 범위(선택). 값이 어긋나도 요청을 거절하지 않고 없는 것으로 보므로 검증 애너테이션을 붙이지 않는다. */
@JsonDeserialize(using = DamiMapView.LenientDeserializer.class)
public record DamiMapView(Double south, Double west, Double north, Double east) {

    /** null·비유한·범위 밖·뒤집힌 값이 있으면 비어 있다. */
    public Optional<MapBounds> toBounds() {
        if (!within(south, 90) || !within(north, 90) || !within(west, 180) || !within(east, 180)
                || south >= north || west >= east) {
            return Optional.empty();
        }
        return Optional.of(new MapBounds(south, west, north, east));
    }

    /** NaN 과의 비교는 늘 false 라 NaN 도 걸러진다. */
    private static boolean within(Double value, double limit) {
        return value != null && Math.abs(value) <= limit;
    }

    /** 객체가 아니거나 좌표가 숫자가 아니어도 본문 전체를 400 으로 돌려보내지 않고 그 값만 없는 것으로 읽는다. */
    static class LenientDeserializer extends ValueDeserializer<DamiMapView> {

        @Override
        public DamiMapView deserialize(JsonParser p, DeserializationContext ctxt) {
            JsonNode node = ctxt.readTree(p);
            return node == null || !node.isObject() ? null
                    : new DamiMapView(number(node, "south"), number(node, "west"), number(node, "north"),
                            number(node, "east"));
        }

        private static Double number(JsonNode node, String name) {
            JsonNode value = node.get(name);
            return value != null && value.isNumber() ? value.doubleValue() : null;
        }
    }
}
