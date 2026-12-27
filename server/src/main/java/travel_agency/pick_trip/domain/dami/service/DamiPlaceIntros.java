package travel_agency.pick_trip.domain.dami.service;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import lombok.extern.slf4j.Slf4j;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;
import travel_agency.pick_trip.domain.content.entity.TravelContent;

/**
 * 담이 장소 카드에 붙일 한 줄 소개. 미리 쓰고 검수한 문장(classpath:dami/place-intros.tsv)을 읽는다.
 * 모델이 매번 쓰면 답이 1초 가까이 느려져 서버가 붙인다.
 */
@Slf4j
@Component
public class DamiPlaceIntros {

    static final String RESOURCE = "dami/place-intros.tsv";

    /** 아직 문장이 없는 새 장소에 쓸 소개글 앞부분의 길이. */
    static final int MAX_FALLBACK = 60;

    private final Map<String, String> intros;

    public DamiPlaceIntros() {
        this(readResource());
    }

    private DamiPlaceIntros(List<String> lines) {
        this.intros = parse(lines);
    }

    public static DamiPlaceIntros fromLines(List<String> lines) {
        return new DamiPlaceIntros(lines);
    }

    /** 써 둔 문장, 없으면 소개글 앞부분, 그것도 없으면 빈 문자열. */
    public String of(TravelContent content) {
        String intro = intros.get(content.getSourceContentId());
        if (intro == null) {
            intro = DamiText.intro(content.getSummary(), MAX_FALLBACK);
        }
        return intro == null ? "" : intro;
    }

    private static List<String> readResource() {
        try (InputStream in = new ClassPathResource(RESOURCE).getInputStream()) {
            return new String(in.readAllBytes(), StandardCharsets.UTF_8).lines().toList();
        } catch (IOException e) {
            log.warn("담이 한 줄 소개 파일을 읽지 못해 소개글만 사용한다: {}", RESOURCE, e);
            return List.of();
        }
    }

    /** 한 줄이 {@code 장소 id<탭>장소 이름<탭>한 줄 소개}다. 이름은 사람이 알아보라고 적어 둔 것이라 읽지 않는다. */
    private static Map<String, String> parse(List<String> lines) {
        Map<String, String> result = new HashMap<>();
        for (String line : lines) {
            if (line.isBlank() || line.startsWith("#")) {
                continue;
            }
            String[] cells = line.split("\t", -1);
            if (cells.length != 3 || cells[0].isBlank() || cells[2].isBlank()) {
                log.warn("담이 한 줄 소개 행의 형식이 틀려 건너뛴다: {}", line);
                continue;
            }
            result.put(cells[0].strip(), cells[2].strip());
        }
        return Map.copyOf(result);
    }
}
