package travel_agency.pick_trip.infra.ai.dami;

import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.springframework.ai.converter.BeanOutputConverter;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

/**
 * 담이 답 record 로 Anthropic 구조화 출력(output_config.format)용 스키마를 만든다.
 * Spring AI 는 {@code @Nullable} 필드를 required 에서 빼기만 하고 null 을 허용하지 않는다. 그대로 보내면
 * 모델이 null(=동행 해제)을 쓸 수 없으므로, 그런 필드를 required 에 다시 넣고 null 을 허용한다.
 *
 * <p>Claude 5.5 이하는 요청 하나에서 null 을 허용하는 필드(anyOf 또는 type 배열)를 16개까지만 받는다.
 * 지금은 부품 안내가 있으면 14개, 없으면 10개다. 필드를 더해 넘게 되면 action 종류별 anyOf 로 나눈다.
 */
final class DamiReplySchema {

    private static final JsonMapper MAPPER = JsonMapper.shared();

    private DamiReplySchema() {
    }

    static String of(Class<?> replyType) {
        JsonNode schema = MAPPER.readTree(new BeanOutputConverter<>(replyType).getJsonSchema());
        ((ObjectNode) schema).remove("$schema");
        requireAllAllowingNull(schema);
        return schema.toString();
    }

    private static void requireAllAllowingNull(JsonNode node) {
        if (node instanceof ObjectNode object && object.get("properties") instanceof ObjectNode properties) {
            Set<String> required = new HashSet<>();
            object.path("required").forEach(name -> required.add(name.asString()));
            ArrayNode all = MAPPER.createArrayNode();
            for (String name : List.copyOf(properties.propertyNames())) {
                if (!required.contains(name)) {
                    properties.set(name, allowNull((ObjectNode) properties.get(name)));
                }
                all.add(name);
            }
            object.set("required", all);
        }
        node.forEach(DamiReplySchema::requireAllAllowingNull);
    }

    /** enum 은 type 배열로 null 을 허용할 수 없어 anyOf 로 나눈다. 필드 설명은 anyOf 옆에 남긴다. */
    private static ObjectNode allowNull(ObjectNode property) {
        if (!property.has("enum")) {
            property.set("type", MAPPER.createArrayNode().add(property.get("type").asString()).add("null"));
            return property;
        }
        ObjectNode nullable = MAPPER.createObjectNode();
        JsonNode description = property.remove("description");
        nullable.putArray("anyOf").add(property).addObject().put("type", "null");
        if (description != null) {
            nullable.set("description", description);
        }
        return nullable;
    }
}
