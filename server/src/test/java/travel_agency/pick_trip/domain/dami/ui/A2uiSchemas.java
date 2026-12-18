package travel_agency.pick_trip.domain.dami.ui;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.springframework.core.io.Resource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;

import com.networknt.schema.Error;
import com.networknt.schema.InputFormat;
import com.networknt.schema.Schema;
import com.networknt.schema.SchemaLocation;
import com.networknt.schema.SchemaRegistry;
import com.networknt.schema.SchemaRegistryConfig;
import com.networknt.schema.SpecificationVersion;
import com.networknt.schema.regex.JDKRegularExpressionFactory;
import com.networknt.schema.regex.RegularExpression;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * 공식 A2UI v1.0 JSON Schema로 담이 여행 카탈로그와 A2UI 메시지를 검증하는 테스트 유틸.
 *
 * <p>labs의 {@code test_spec_conformance.py}와 같은 방식이다. {@code a2ui/v1_0/*.json}을 각 파일의 {@code $id}로 등록하고,
 * 메시지 스키마가 {@code catalog.json#/$defs/anyComponent}로 부품을 찾으므로 우리 카탈로그를 규격 주소
 * {@code https://a2ui.org/specification/v1_0/catalog.json}에 등록한다. 원격 스키마는 내려받지 않는다.
 */
final class A2uiSchemas {

    static final String CATALOG_RESOURCE = "a2ui/dami-travel-catalog.json";

    private static final String SPEC_BASE = "https://a2ui.org/specification/v1_0/";
    private static final String SPEC_CATALOG_ID = SPEC_BASE + "catalog.json";
    private static final String CATALOG_DEFINITION_ID = SPEC_BASE + "catalog_definition.json";
    private static final String AGENT_TO_RENDERER_LIST_ID = SPEC_BASE + "json/agent_to_renderer_list.json";
    private static final String SPEC_SCHEMAS_PATTERN = "classpath*:a2ui/v1_0/*.json";

    private static final JsonMapper MAPPER = JsonMapper.builder().build();

    private A2uiSchemas() {
    }

    /** 카탈로그 JSON이 v1.0 {@code catalog_definition.json}을 통과하는지 본다. 통과하면 빈 목록이다. */
    static List<String> validateCatalog(String catalogJson) {
        return validate(CATALOG_DEFINITION_ID, catalogJson);
    }

    /** A2UI 메시지 배열이 우리 카탈로그 기준으로 v1.0 {@code agent_to_renderer_list.json}을 통과하는지 본다. 통과하면 빈 목록이다. */
    static List<String> validateMessages(String messagesJson) {
        return validate(AGENT_TO_RENDERER_LIST_ID, messagesJson);
    }

    static String readClasspath(String path) {
        try (InputStream in = A2uiSchemas.class.getClassLoader().getResourceAsStream(path)) {
            if (in == null) {
                throw new IllegalStateException("classpath 리소스가 없습니다: " + path);
            }
            return new String(in.readAllBytes(), StandardCharsets.UTF_8);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    private static List<String> validate(String schemaId, String json) {
        Schema schema = RegistryHolder.REGISTRY.getSchema(SchemaLocation.of(schemaId));
        // 참조를 못 풀면 기본값으로는 조용히 넘어가므로, 여기서 먼저 풀어 실패를 드러낸다.
        schema.initializeValidators();
        List<Error> errors = schema.validate(json, InputFormat.JSON);
        return errors.stream()
                .map(error -> error.getInstanceLocation() + ": " + error.getMessage())
                .toList();
    }

    /** 카탈로그 파일이 없을 때 이 클래스 전체가 초기화에 실패하지 않도록 레지스트리는 처음 쓸 때 만든다. */
    private static final class RegistryHolder {
        private static final SchemaRegistry REGISTRY = createRegistry();
    }

    private static SchemaRegistry createRegistry() {
        Map<String, String> schemas = new HashMap<>();
        for (String specSchema : readSpecSchemas()) {
            schemas.put(idOf(specSchema), specSchema);
        }
        String catalog = readClasspath(CATALOG_RESOURCE);
        schemas.put(SPEC_CATALOG_ID, catalog);
        // 카탈로그 안의 "#/components/..." 참조는 카탈로그 자신의 $id 기준으로 풀리므로 그 주소로도 등록한다.
        schemas.putIfAbsent(idOf(catalog), catalog);
        SchemaRegistryConfig config = SchemaRegistryConfig.builder()
                .regularExpressionFactory(A2uiSchemas::compileRegex)
                .build();
        return SchemaRegistry.withDefaultDialect(SpecificationVersion.DRAFT_2020_12,
                builder -> builder.schemaRegistryConfig(config).schemas(schemas));
    }

    /**
     * {@code common_types.json}의 확장 키 패턴은 UAX #31 속성({@code \p{XID_Start}}, {@code \p{XID_Continue}})을 쓰는데
     * JDK 정규식은 이 이름을 모른다. UAX #31 기본 식별자(ID_Start/ID_Continue)를 따르는 JDK 식별자 속성으로 바꿔 컴파일한다.
     */
    private static RegularExpression compileRegex(String regex) {
        String jdkRegex = regex
                .replace("\\p{XID_Start}", "\\p{javaUnicodeIdentifierStart}")
                .replace("\\p{XID_Continue}", "\\p{javaUnicodeIdentifierPart}");
        return JDKRegularExpressionFactory.getInstance().getRegularExpression(jdkRegex);
    }

    private static List<String> readSpecSchemas() {
        try {
            Resource[] resources = new PathMatchingResourcePatternResolver().getResources(SPEC_SCHEMAS_PATTERN);
            if (resources.length == 0) {
                throw new IllegalStateException("A2UI v1.0 스키마가 없습니다: " + SPEC_SCHEMAS_PATTERN);
            }
            List<String> contents = new ArrayList<>();
            for (Resource resource : resources) {
                contents.add(resource.getContentAsString(StandardCharsets.UTF_8));
            }
            return contents;
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    private static String idOf(String schemaJson) {
        JsonNode id = MAPPER.readTree(schemaJson).get("$id");
        if (id == null || !id.isString()) {
            throw new IllegalStateException("$id가 없는 스키마입니다.");
        }
        return id.asString();
    }
}
