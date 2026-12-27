package travel_agency.pick_trip.infra.ai.dami;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.anthropic.models.messages.OutputConfig;
import com.networknt.schema.InputFormat;
import com.networknt.schema.SchemaRegistry;
import com.networknt.schema.SpecificationVersion;
import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.ai.anthropic.AnthropicChatModel;
import org.springframework.ai.anthropic.AnthropicChatOptions;
import org.springframework.ai.chat.client.ChatClient;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import travel_agency.pick_trip.domain.basket.entity.TravelCondition;
import travel_agency.pick_trip.domain.dami.dto.request.DamiMessageRequest;
import travel_agency.pick_trip.domain.dami.dto.request.DamiTrip;
import travel_agency.pick_trip.domain.dami.dto.response.DamiAction;
import travel_agency.pick_trip.domain.dami.dto.response.DamiActionType;
import travel_agency.pick_trip.domain.dami.service.DamiActionValidator;
import travel_agency.pick_trip.domain.dami.service.DamiTools;
import travel_agency.pick_trip.gloal.error.ErrorCode;
import travel_agency.pick_trip.infra.ai.dami.DamiAiClient.ClosedInfo;

/** 담이 답의 형식을 Anthropic 구조화 출력(output_config.format)으로 강제하는지 스키마와 실제 요청 본문으로 확인한다. */
class DamiStructuredOutputTest {

    private static final JsonMapper JSON = JsonMapper.shared();

    /** Claude 5.5 이하(담이의 Haiku 5.5 포함)의 요청당 한도. 넘으면 API 가 400 을 돌려준다. */
    private static final int MAX_UNION_PARAMETERS = 16;

    private static final String ACTIONS_SCHEMA = """
            {"type": "array", "items": {
              "type": "object",
              "properties": {
                "type": {"type": "string", "enum": ["SET_REGION", "SET_TRIP_DATE", "SET_COMPANION", "SET_STYLES",
                  "SET_TRAVEL_MODES", "SET_DEPART_TIME", "ADD_PLACES", "REMOVE_PLACE", "SET_PRIORITY", "SET_STAY_MINUTES"]},
                "reason": {"type": "string", "description": "바꾼 이유(60자 이내 한 줄). 없으면 빈 문자열"},
                "region": {"type": ["string", "null"]},
                "startDate": {"type": ["string", "null"],
                  "description": "SET_TRIP_DATE일 때 시작일 yyyy-MM-dd(오늘 이후). 다른 action은 null"},
                "nights": {"type": ["string", "null"],
                  "description": "SET_TRIP_DATE일 때 박 수(0~30 정수). 다른 action은 null"},
                "companion": {"type": ["string", "null"],
                  "description": "SET_COMPANION일 때 WITH_CHILD, WITH_PARENTS, WHOLE_FAMILY 중 하나. 동행을 지우려면 null"},
                "styles": {"type": ["array", "null"], "items": {"type": "string", "enum": ["WITH_CHILD", "WITH_PARENTS",
                  "WHOLE_FAMILY", "LESS_WALKING", "NATURE_FOCUSED", "EXPERIENCE_FOCUSED", "FOOD_FOCUSED", "INDOOR_ALTERNATIVE"]}},
                "travelModes": {"type": ["array", "null"], "items": {"type": "string", "enum": ["CAR", "TRANSIT"]}},
                "contentIds": {"type": ["array", "null"], "items": {"type": "string"}},
                "priority": {"anyOf": [{"type": "string", "enum": ["MUST_VISIT", "PREFERRED", "OPTIONAL"]}, {"type": "null"}],
                  "description": "SET_PRIORITY일 때 MUST_VISIT, PREFERRED, OPTIONAL 중 하나. 다른 action은 null"},
                "stayMinutes": {"type": ["string", "null"],
                  "description": "SET_STAY_MINUTES일 때 머무는 시간(분, 10~480 정수). 다른 action은 null"},
                "departTime": {"type": ["string", "null"],
                  "description": "SET_DEPART_TIME일 때 첫째 날 출발 시각 HH:mm(05:00~18:00). 다른 action은 null"}},
              "required": ["type", "reason", "region", "startDate", "nights", "companion", "styles", "travelModes", "contentIds",
                "priority", "stayMinutes", "departTime"],
              "additionalProperties": false}}
            """;

    private static final String UI_SCHEMA = """
            {"type": "array", "items": {
              "type": "object",
              "properties": {
                "component": {"type": "string",
                  "description": "PlaceCard, DatePicker, PlaceCompare, PlanPreview, AskDami, PrimaryButton 중 하나"},
                "contentIds": {"type": ["array", "null"], "items": {"type": "string"},
                  "description": "PlaceCompare일 때 비교할 두 곳의 contentId. 다른 부품은 null"},
                "question": {"type": ["string", "null"],
                  "description": "AskDami일 때 사용자가 이어서 물어볼 질문(30자 이내 한 줄). 다른 부품은 null"},
                "reason": {"type": ["string", "null"],
                  "description": "PlaceCompare일 때 권하는 이유(40자 이내 한 줄). 다른 부품은 null"},
                "recommendId": {"type": ["string", "null"],
                  "description": "PlaceCompare일 때 권하는 곳의 contentId(contentIds 중 하나). 다른 부품은 null"}},
              "required": ["component", "contentIds", "question", "reason", "recommendId"],
              "additionalProperties": false}}
            """;

    private static String expectedSchema(boolean withUi) {
        return """
                {"type": "object",
                 "properties": {
                   "actions": %s,
                   "companionNote": {"type": "string",
                     "description": "이번 메시지로 알게 된, 고를 말에 없는 동행(20자 이내 한 줄, 예: 친구들과). 없으면 빈 문자열"},
                   "conditions": {"type": "array", "items": {"type": "string",
                     "enum": ["TRIP_DATE", "COMPANION", "TRAVEL_MODES", "STYLES"]},
                     "description": "이번 답의 장소를 고를 때 실제로 쓴 여행 조건. 가정으로만 쓴 조건은 뺀다. 없으면 빈 배열"},
                   "mood": {"type": "string", "enum": ["neutral", "happy", "thinking", "surprised", "sad", "cheer"]},
                   "places": {"type": "array", "items": {
                     "type": "object",
                     "properties": {"contentId": {"type": "string"}},
                     "required": ["contentId"],
                     "additionalProperties": false}},
                   "suggestions": {"type": "array", "items": {"type": "string"}},
                   "text": {"type": "string"}%s},
                 "required": ["actions", "companionNote", "conditions", "mood", "places", "suggestions", "text"%s],
                 "additionalProperties": false}
                """.formatted(ACTIONS_SCHEMA, withUi ? ", \"ui\": " + UI_SCHEMA : "", withUi ? ", \"ui\"" : "");
    }

    /** 스키마가 시키는 대로 쓰지 않는 필드를 모두 null 로 채운 동행 해제 답. */
    private static String clearCompanionReply(boolean withUi) {
        return """
                {"actions":[{"type":"SET_COMPANION","reason":"","companion":null,"contentIds":null,"departTime":null,"nights":null,\
                "priority":null,"region":null,"startDate":null,"stayMinutes":null,"styles":null,"travelModes":null}],\
                "companionNote":"","conditions":[],"mood":"happy","places":[],"suggestions":[],"text":"동행을 지웠어요."%s}"""
                .formatted(withUi ? ",\"ui\":[{\"component\":\"DatePicker\",\"contentIds\":null,\"question\":null,"
                        + "\"reason\":null,\"recommendId\":null}]" : "");
    }

    private final DamiMessageRequest request = new DamiMessageRequest("동행 지워 줘", List.of(),
            new DamiTrip(null, null, TravelCondition.WITH_CHILD, null, null, null, null), LocalDate.of(2026, 12, 12));
    private final ClaudeDamiClient schemaClient = new ClaudeDamiClient(null);

    private final List<JsonNode> bodies = new CopyOnWriteArrayList<>();
    private final List<Map<String, String>> headers = new CopyOnWriteArrayList<>();
    private final List<String> responses = new ArrayList<>();
    private int status = 200;
    private HttpServer server;

    @BeforeEach
    void startFakeAnthropic() throws Exception {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/", exchange -> {
            bodies.add(JSON.readTree(exchange.getRequestBody().readAllBytes()));
            Map<String, String> sent = new HashMap<>();
            exchange.getRequestHeaders().forEach((name, values) -> sent.put(name.toLowerCase(Locale.ROOT), values.get(0)));
            headers.add(sent);
            byte[] body = responses.get(Math.min(bodies.size(), responses.size()) - 1).getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(status, body.length);
            exchange.getResponseBody().write(body);
            exchange.close();
        });
        server.start();
    }

    @AfterEach
    void stopFakeAnthropic() {
        server.stop(0);
    }

    private static String message(String stopReason, String content) {
        return """
                {"id":"msg_1","type":"message","role":"assistant","model":"claude-haiku-5-5","stop_sequence":null,
                 "stop_reason":"%s","content":[%s],"usage":{"input_tokens":1,"output_tokens":1}}""".formatted(stopReason, content);
    }

    private static String toolUse(String id) {
        return message("tool_use", "{\"type\":\"tool_use\",\"id\":\"%s\",\"name\":\"getPlaceDetail\",\"input\":{\"contentId\":\"1\"}}".formatted(id));
    }

    private static String text(String stopReason, String text) {
        return message(stopReason, "{\"type\":\"text\",\"text\":%s}".formatted(JSON.writeValueAsString(text)));
    }

    private String baseUrl() {
        return "http://127.0.0.1:" + server.getAddress().getPort();
    }

    private ClaudeDamiClient client() {
        return client(Duration.ofSeconds(17));
    }

    private ClaudeDamiClient client(Duration timeout) {
        return new ClaudeDamiClient(new DamiAiConfig().damiChatClient(new DamiProperties(baseUrl(), "sk-ant-test", "gw-test",
                "claude-haiku-5-5", 8000, timeout, Duration.ofSeconds(45), 1, 1, 1, 1, true, null)));
    }

    private static DamiTools tools() {
        return new DamiTools(null, null, null, null, 6);
    }

    private JsonNode schema(boolean withUi) {
        return JSON.readTree(schemaClient.outputSchema(withUi));
    }

    @ParameterizedTest(name = "withUi={0}")
    @ValueSource(booleans = {true, false})
    @DisplayName("스키마는 모든 필드를 required 로 두고 선택 필드에 null 을 허용하며, API 가 받지 않는 키가 없다.")
    void schemaAllowsNullForOptionalFields(boolean withUi) {
        // then: 허용되지 않는 키가 끼어들면 API 가 요청을 거절할 수 있어 스키마 전체를 비교한다.
        assertThat(schema(withUi)).isEqualTo(JSON.readTree(expectedSchema(withUi)));
    }

    @Test
    @DisplayName("action 과 부품은 종류부터 쓰게 하고, 추천 장소는 contentId 만 쓰게 한다.")
    void schemaPropertyOrder() {
        // Claude 는 스키마 순서대로 쓴다. type 이 마지막이면 종류를 정하기 전에 값을 쓰고,
        // 항목의 마지막 필드가 긴 문장이면 배열이 첫 항목에서 끝날 수 있다.
        JsonNode properties = schema(true).get("properties");

        assertThat(List.copyOf(properties.at("/actions/items/properties").propertyNames()))
                .startsWith("type", "reason").endsWith("departTime");
        assertThat(List.copyOf(properties.at("/places/items/properties").propertyNames())).containsExactly("contentId");
        assertThat(properties.at("/ui/items/properties").propertyNames().iterator().next()).isEqualTo("component");
    }

    @ParameterizedTest(name = "withUi={0}")
    @ValueSource(booleans = {true, false})
    @DisplayName("null 을 허용하는 필드 수가 구조화 출력 한도를 넘지 않는다.")
    void schemaStaysWithinUnionLimit(boolean withUi) {
        assertThat(countUnions(schema(withUi))).isEqualTo(withUi ? 14 : 10).isLessThanOrEqualTo(MAX_UNION_PARAMETERS);
    }

    private static int countUnions(JsonNode node) {
        int count = node.isObject() && (node.has("anyOf") || node.path("type").isArray()) ? 1 : 0;
        for (JsonNode child : node) {
            count += countUnions(child);
        }
        return count;
    }

    @ParameterizedTest(name = "withUi={0}")
    @ValueSource(booleans = {true, false})
    @DisplayName("스키마는 companion 이 null 인 동행 해제를 통과시키고, companion 이 빠진 답은 막는다.")
    void schemaAcceptsCompanionClear(boolean withUi) {
        // given
        var validator = SchemaRegistry.withDefaultDialect(SpecificationVersion.DRAFT_2020_12)
                .getSchema(schemaClient.outputSchema(withUi), InputFormat.JSON);
        String reply = clearCompanionReply(withUi);

        // when & then
        assertThat(validator.validate(reply, InputFormat.JSON)).isEmpty();
        assertThat(validator.validate(reply.replace("\"companion\":null,", ""), InputFormat.JSON)).isNotEmpty();
    }

    @ParameterizedTest(name = "withUi={0}")
    @ValueSource(booleans = {true, false})
    @DisplayName("도구 왕복의 모든 요청에 스키마가 실리고 기본 옵션·도구·캐시·헤더가 그대로다.")
    void everyRoundTripCarriesSchemaAndDefaults(boolean withUi) {
        // given
        responses.addAll(List.of(toolUse("t1"), toolUse("t2"), text("end_turn", clearCompanionReply(withUi))));

        // when
        client().reply(request, tools(), withUi, ClosedInfo.none());

        // then
        assertThat(bodies).hasSize(3);
        assertThat(bodies).allSatisfy(body -> {
            assertThat(body.at("/output_config/format/type").asString()).isEqualTo("json_schema");
            // 모델이 쓰는 순서가 스키마 순서라, 순서까지 같은지 문자열로 비교한다.
            assertThat(body.at("/output_config/format/schema").toString()).isEqualTo(schema(withUi).toString());
            assertThat(body.path("model").asString()).isEqualTo("claude-haiku-5-5");
            assertThat(body.path("max_tokens").asInt()).isEqualTo(8000);
            // 형식 설명은 스키마가 대신한다. 시스템 프롬프트에는 지시문만 남고 캐시 표시가 붙는다.
            assertThat(body.get("system")).hasSize(1);
            assertThat(body.at("/system/0/text").asString()).isEqualTo(schemaClient.systemPrompt(withUi));
            assertThat(body.at("/system/0/cache_control/type").asString()).isEqualTo("ephemeral");
            assertThat(body.get("tools").valueStream().map(t -> t.get("name").asString()))
                    .containsExactlyInAnyOrder("findPlaces", "getPlaceDetail");
            assertThat(body.get("tools").get(1).at("/cache_control/type").asString()).isEqualTo("ephemeral");
            // strict 도구는 스키마와 한도를 나눠 쓴다.
            assertThat(body.get("tools").valueStream().filter(t -> t.path("strict").asBoolean(false))).isEmpty();
            assertThat(body.get("messages").toString()).doesNotContain("json_schema", "additionalProperties");
        });
        assertThat(bodies.getFirst().get("messages")).hasSize(1);
        assertThat(bodies.getFirst().at("/messages/0/content").toString())
                .contains(JSON.writeValueAsString(schemaClient.buildUserPrompt(request, ClosedInfo.none())));
        // 캐시가 이어지려면 도구·시스템·형식이 왕복마다 같아야 한다.
        assertThat(bodies).extracting(b -> b.get("tools").toString() + b.get("system") + b.get("output_config")).containsOnly(
                bodies.get(0).get("tools").toString() + bodies.get(0).get("system") + bodies.get(0).get("output_config"));
        assertThat(headers).allSatisfy(sent -> assertThat(sent)
                .containsEntry("x-api-key", "sk-ant-test")
                .containsEntry("cf-aig-authorization", "Bearer gw-test")
                .containsEntry("x-stainless-timeout", "17")
                .doesNotContainKey("authorization"));
    }

    @Test
    @DisplayName("스키마를 실어도 SDK 재시도는 꺼져 있다.")
    void retriesStayOff() {
        // given: 상한이 1초면 DamiRetryInterceptor 는 다시 보내지 않으므로, 두 번 이상 가면 SDK 가 보낸 것이다.
        status = 529;
        responses.add("{\"type\":\"error\",\"error\":{\"type\":\"overloaded_error\",\"message\":\"busy\"}}");

        // when & then
        assertThatThrownBy(() -> client(Duration.ofSeconds(1)).reply(request, tools(), true, ClosedInfo.none()))
                .extracting("errorCode").isEqualTo(ErrorCode.DAMI_PROVIDER_FAILED);
        assertThat(bodies).hasSize(1);
    }

    @Test
    @DisplayName("기본 옵션에 effort 가 있어도 스키마가 덮어쓰지 않는다.")
    void schemaKeepsDefaultEffort() {
        // given: Spring AI 는 호출별 옵션의 outputConfig 로 기본 outputConfig 를 통째로 바꾼다.
        responses.add(text("end_turn", clearCompanionReply(false)));
        ChatClient chatClient = DamiAiConfig.chatClient(AnthropicChatModel.builder()
                .options(AnthropicChatOptions.builder().apiKey("k").baseUrl(baseUrl()).model("claude-haiku-5-5")
                        .maxTokens(100).effort(OutputConfig.Effort.LOW).build())
                .build());

        // when
        new ClaudeDamiClient(chatClient).reply(request, tools(), false, ClosedInfo.none());

        // then
        assertThat(bodies.get(0).at("/output_config/effort").asString()).isEqualTo("low");
        assertThat(bodies.get(0).at("/output_config/format/schema")).isEqualTo(schema(false));
    }

    @ParameterizedTest(name = "withUi={0}")
    @ValueSource(booleans = {true, false})
    @DisplayName("스키마대로 온 동행 해제 답은 검증까지 거쳐 companion 이 null 인 action 으로 남는다.")
    void companionClearSurvivesToValidatedAction(boolean withUi) {
        // given
        responses.add(text("end_turn", clearCompanionReply(withUi)));

        // when
        DamiModelReply reply = client().reply(request, tools(), withUi, ClosedInfo.none());
        List<DamiAction> actions = new DamiActionValidator(null).validate(
                reply.actions().stream().map(DamiModelReply.ModelAction::toAction).toList(), request.trip(), request.today());

        // then
        assertThat(actions).singleElement().satisfies(action -> {
            assertThat(action.type()).isEqualTo(DamiActionType.SET_COMPANION);
            assertThat(action.companion()).isNull();
        });
    }

    @ParameterizedTest
    @ValueSource(strings = {"max_tokens", "refusal"})
    @DisplayName("형식을 강제해도 잘리거나 거절된 답은 실패로 끝낸다.")
    void cutOffReplyStillFails(String stopReason) {
        // given
        responses.add(text(stopReason, clearCompanionReply(false)));

        // when & then
        assertThatThrownBy(() -> client().reply(request, tools(), false, ClosedInfo.none()))
                .extracting("errorCode").isEqualTo(ErrorCode.DAMI_PROVIDER_FAILED);
    }
}
