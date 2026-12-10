package travel_agency.pick_trip.domain.content.service;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;
import lombok.extern.slf4j.Slf4j;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;
import travel_agency.pick_trip.domain.content.entity.FamilyTag;
import travel_agency.pick_trip.domain.content.entity.IndoorOutdoor;
import travel_agency.pick_trip.domain.content.entity.WalkingLevel;

/**
 * 사람이 검수한 보정 값(classpath:content-traits/overrides.csv)을 읽는다.
 * 각 필드가 null이면 규칙 값을 쓴다.
 */
@Slf4j
@Component
public class ContentTraitOverrides {

    private static final String RESOURCE = "content-traits/overrides.csv";

    private final Map<String, Override> overrides;

    public ContentTraitOverrides() {
        this.overrides = parse(readResource());
    }

    private ContentTraitOverrides(List<String> lines) {
        this.overrides = parse(lines);
    }

    public static ContentTraitOverrides fromLines(List<String> lines) {
        return new ContentTraitOverrides(lines);
    }

    public Optional<Override> find(String contentId) {
        return Optional.ofNullable(overrides.get(contentId));
    }

    public record Override(WalkingLevel walkingLevel, IndoorOutdoor indoorOutdoor, Set<FamilyTag> familyTags) {
    }

    private static List<String> readResource() {
        try (InputStream in = new ClassPathResource(RESOURCE).getInputStream()) {
            return new String(in.readAllBytes(), StandardCharsets.UTF_8).lines().toList();
        } catch (IOException e) {
            log.warn("보정 CSV를 읽지 못해 규칙 값만 사용한다: {}", RESOURCE, e);
            return List.of();
        }
    }

    private static Map<String, Override> parse(List<String> lines) {
        Map<String, Override> result = new HashMap<>();
        // 첫 줄은 머리글
        for (String line : lines.stream().skip(1).toList()) {
            if (line.isBlank() || line.startsWith("#")) {
                continue;
            }
            // shortcut: 따옴표로 감싼 CSV 칸은 지원하지 않는다. 메모에 쉼표가 있어도 앞 4칸만 읽으므로 문제없다.
            String[] cells = line.split(",", -1);
            if (cells.length < 4) {
                log.warn("보정 CSV 행의 칸 수가 부족해 건너뛴다: {}", line);
                continue;
            }
            try {
                result.put(cells[0].trim(), new Override(
                        parseEnum(WalkingLevel.class, cells[1]),
                        parseEnum(IndoorOutdoor.class, cells[2]),
                        parseTags(cells[3])));
            } catch (IllegalArgumentException e) {
                log.warn("보정 CSV 행을 건너뛴다: {} ({})", line, e.getMessage());
            }
        }
        return Map.copyOf(result);
    }

    private static <E extends Enum<E>> E parseEnum(Class<E> type, String cell) {
        String value = cell.trim();
        return value.isEmpty() ? null : Enum.valueOf(type, value);
    }

    private static Set<FamilyTag> parseTags(String cell) {
        String value = cell.trim();
        if (value.isEmpty()) {
            return null;
        }
        if (value.equals("-")) {
            return Set.of();
        }
        return Arrays.stream(value.split(";"))
                .map(String::trim)
                .map(FamilyTag::valueOf)
                .collect(Collectors.toUnmodifiableSet());
    }
}
