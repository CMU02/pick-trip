package travel_agency.pick_trip.domain.content;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import lombok.extern.slf4j.Slf4j;
import org.springframework.core.io.ClassPathResource;

/**
 * 대형마트나 화장품 매장처럼 여행지로 보기 어려운 매장(classpath:content/everyday-stores.tsv).
 * 관광공사 분류로는 화개장터 같은 시장과 나뉘지 않아 사람이 고른 목록을 쓴다.
 */
@Slf4j
public final class EverydayStores {

    static final String RESOURCE = "content/everyday-stores.tsv";

    /** 장소 id → 이 매장을 찾는 말. */
    private static final Map<String, List<String>> STORES = parse(readResource());

    private EverydayStores() {
    }

    public static boolean contains(String contentId) {
        return contentId != null && STORES.containsKey(contentId);
    }

    public static Set<String> ids() {
        return STORES.keySet();
    }

    /**
     * 키워드가 이 매장을 찾는 말인지. 이름에 든 말로 보면 "영주"로 찾을 때도 "올리브영 경북영주점"이 나온다.
     */
    public static boolean isNamedBy(String contentId, String keyword) {
        if (keyword == null || !contains(contentId)) {
            return false;
        }
        return STORES.get(contentId).stream().anyMatch(compact(keyword)::contains);
    }

    private static String compact(String text) {
        return text.replaceAll("\\s", "").toLowerCase(Locale.ROOT);
    }

    private static List<String> readResource() {
        try (InputStream in = new ClassPathResource(RESOURCE).getInputStream()) {
            return new String(in.readAllBytes(), StandardCharsets.UTF_8).lines().toList();
        } catch (IOException e) {
            log.warn("매장 목록을 읽지 못해 다른 장소와 똑같이 다룬다: {}", RESOURCE, e);
            return List.of();
        }
    }

    static Map<String, List<String>> parse(List<String> lines) {
        Map<String, List<String>> result = new HashMap<>();
        for (String line : lines) {
            if (line.isBlank() || line.startsWith("#")) {
                continue;
            }
            String[] cells = line.split("\t", -1);
            // 빈 말이 남으면 모든 키워드에 걸린다.
            List<String> words = cells.length != 3 ? List.of()
                    : Arrays.stream(cells[2].split(";")).map(EverydayStores::compact).filter(w -> !w.isEmpty()).toList();
            if (words.isEmpty() || cells[0].isBlank()) {
                log.warn("매장 목록 행의 형식이 틀려 건너뛴다: {}", line);
                continue;
            }
            result.put(cells[0].strip(), words);
        }
        return Map.copyOf(result);
    }
}
