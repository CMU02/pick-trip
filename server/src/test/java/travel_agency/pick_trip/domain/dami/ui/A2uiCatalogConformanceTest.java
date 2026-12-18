package travel_agency.pick_trip.domain.dami.ui;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.HashSet;
import java.util.List;
import java.util.Set;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

class A2uiCatalogConformanceTest {

    private static final JsonMapper MAPPER = JsonMapper.builder().build();

    @Test
    @DisplayName("담이 여행 카탈로그는 A2UI v1.0 카탈로그 정의 스키마를 통과한다.")
    void catalog_conformsToV1CatalogDefinition() {
        // given
        String catalogJson = A2uiSchemas.readClasspath(A2uiSchemas.CATALOG_RESOURCE);

        // when
        List<String> errors = A2uiSchemas.validateCatalog(catalogJson);

        // then
        assertThat(errors).isEmpty();
    }

    @Test
    @DisplayName("카탈로그에는 설계한 부품 8개만 있고 카탈로그 id와 규격 버전이 맞다.")
    void catalog_hasExactlyTheDesignedComponents() {
        // given
        String catalogJson = A2uiSchemas.readClasspath(A2uiSchemas.CATALOG_RESOURCE);

        // when
        JsonNode catalog = MAPPER.readTree(catalogJson);
        Set<String> componentNames = new HashSet<>(catalog.get("components").propertyNames());

        // then
        assertThat(componentNames).containsExactlyInAnyOrder(
                "Stack", "PlaceCard", "DatePicker", "CompanionPicker",
                "PlaceCompare", "PlanPreview", "AskDami", "PrimaryButton");
        assertThat(catalog.get("catalogId").asString()).isEqualTo("pick-trip:dami-travel/1");
        assertThat(catalog.get("protocolVersion").asString()).isEqualTo("1.0");
    }

    @Test
    @DisplayName("설계 문서 예시의 createSurface 메시지는 우리 카탈로그 기준 A2UI v1.0 메시지 스키마를 통과한다.")
    void messages_designExampleConformsToV1() {
        // given
        String messagesJson = DESIGN_EXAMPLE_MESSAGES;

        // when
        List<String> errors = A2uiSchemas.validateMessages(messagesJson);

        // then
        assertThat(errors).isEmpty();
    }

    @Test
    @DisplayName("카탈로그에 없는 부품을 쓴 메시지는 A2UI v1.0 메시지 스키마를 통과하지 못한다.")
    void messages_unknownComponentRejected() {
        // given
        String messagesJson = DESIGN_EXAMPLE_MESSAGES.replace("\"AskDami\"", "\"FlightOption\"");

        // when
        List<String> errors = A2uiSchemas.validateMessages(messagesJson);

        // then
        assertThat(errors).isNotEmpty();
    }

    /** 설계 문서 "서버 검증과 조립"의 조립 결과 예시. */
    private static final String DESIGN_EXAMPLE_MESSAGES = """
            [{
              "version": "1.0",
              "createSurface": {
                "surfaceId": "dami-00000000-0000-0000-0000-000000000000",
                "catalogId": "pick-trip:dami-travel/1",
                "components": [
                  { "id": "root", "component": "Stack", "children": ["c1", "c2"] },
                  { "id": "c1", "component": "DatePicker",
                    "startDate": { "@path": "/trip/startDate" }, "nights": { "@path": "/trip/nights" },
                    "action": { "event": { "name": "set_trip_date" } } },
                  { "id": "c2", "component": "AskDami", "question": "1박이면 충분해?",
                    "action": { "event": { "name": "ask_dami", "userMessage": "1박이면 충분해?" } } }
                ],
                "dataModel": { "trip": { "startDate": null, "nights": null, "companion": null }, "places": { } }
              }
            }]
            """;
}
