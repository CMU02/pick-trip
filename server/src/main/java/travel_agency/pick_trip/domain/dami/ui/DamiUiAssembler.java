package travel_agency.pick_trip.domain.dami.ui;

import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.TreeMap;
import java.util.UUID;
import java.util.function.Function;
import java.util.function.Supplier;
import java.util.stream.Collectors;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;
import travel_agency.pick_trip.domain.content.dto.response.ContentSummaryResponse;
import travel_agency.pick_trip.domain.content.entity.ContentDetail;
import travel_agency.pick_trip.domain.content.entity.DataStatus;
import travel_agency.pick_trip.domain.content.entity.TravelContent;
import travel_agency.pick_trip.domain.content.repository.ContentDetailRepository;
import travel_agency.pick_trip.domain.content.repository.TravelContentRepository;
import travel_agency.pick_trip.domain.content.service.ContentSummaries;
import travel_agency.pick_trip.domain.content.service.ContentTraitService;
import travel_agency.pick_trip.domain.content.service.ContentTraits;
import travel_agency.pick_trip.domain.dami.dto.response.DamiPlace;
import travel_agency.pick_trip.domain.dami.dto.response.DamiStep;
import travel_agency.pick_trip.domain.dami.service.DamiReadiness;
import travel_agency.pick_trip.domain.dami.service.DamiText;
import travel_agency.pick_trip.domain.dami.service.DamiTripState;
import travel_agency.pick_trip.domain.itinerary.scheduling.TravelMode;
import travel_agency.pick_trip.domain.region.Region;
import travel_agency.pick_trip.infra.ai.dami.DamiModelReply.ModelUiBlock;

/**
 * 담이(모델)가 고른 느슨한 부품 목록을 검증하고, 통과한 부품에 DB 데이터와 적용 후 여행 상태를 채워
 * A2UI v1.0 {@code createSurface} 메시지 하나로 조립한다.
 *
 * <p>부품 하나가 규칙을 어기면 그 부품만 버린다. 버린 부품은 개수와 이유 코드만 로그에 남기고 모델 원문은 남기지 않는다.
 * 부품 데이터는 콘텐츠 DB만 읽는다.
 */
@Slf4j
@Component
public class DamiUiAssembler {

    public static final String CATALOG_ID = "pick-trip:dami-travel/1";
    public static final String DATE_PICKER = "DatePicker";
    public static final String PLAN_PREVIEW = "PlanPreview";

    private static final String VERSION = "1.0";
    private static final int MAX_ASK_DAMI = 2;
    private static final int MAX_QUESTION_LENGTH = 30;
    private static final int MAX_REASON_LENGTH = 40;

    private static final String PLACE_CARD = "PlaceCard";
    private static final String PLACE_COMPARE = "PlaceCompare";
    private static final String ASK_DAMI = "AskDami";
    private static final String PRIMARY_BUTTON = "PrimaryButton";
    /** 담이가 고를 수 있는 부품. 레이아웃 {@code Stack}은 서버만 넣으므로 여기 없다. */
    private static final Set<String> SELECTABLE = Set.of(PLACE_CARD, DATE_PICKER, PLACE_COMPARE, PLAN_PREVIEW,
            ASK_DAMI, PRIMARY_BUTTON);

    private static final String DROP_UNKNOWN = "unknown";
    private static final String DROP_WRONG_STEP = "wrongStep";
    private static final String DROP_DUPLICATE = "duplicate";
    private static final String DROP_INVALID = "invalid";
    private static final String DROP_NOT_READY = "notReady";
    private static final String DROP_DATE_SET = "dateSet";
    private static final String DROP_NO_PLACES = "noPlaces";

    private final TravelContentRepository contentRepository;
    private final ContentDetailRepository detailRepository;
    private final ContentTraitService traitService;
    private final Supplier<String> surfaceIds;

    @Autowired
    public DamiUiAssembler(TravelContentRepository contentRepository, ContentDetailRepository detailRepository,
                           ContentTraitService traitService) {
        this(contentRepository, detailRepository, traitService, () -> "dami-" + UUID.randomUUID());
    }

    /** 테스트에서 surface id를 고정하려고 쓴다. */
    public DamiUiAssembler(TravelContentRepository contentRepository, ContentDetailRepository detailRepository,
                           ContentTraitService traitService, Supplier<String> surfaceIds) {
        this.contentRepository = contentRepository;
        this.detailRepository = detailRepository;
        this.traitService = traitService;
        this.surfaceIds = surfaceIds;
    }

    /**
     * 이번 답의 단계와 부품을 남길 때 쓰는 값.
     *
     * @param askedNights 사용자가 말한 숙박 수. 날짜가 없을 때만 날짜선택에 미리 넣는다
     * @param dateChange  날짜를 바꾸겠다고 한 답. 날짜가 있어도 날짜선택을 남긴다
     * @param allowAsk    장소 단계에서 담이에게묻기를 남겨도 되는지
     */
    public record StepUi(DamiStep step, Integer askedNights, boolean dateChange, boolean allowAsk) {}

    /** 검증을 통과한 두곳비교. 두 장소의 카드 데이터를 id 순서대로 담는다. */
    private record Compare(ModelUiBlock block, List<ContentSummaryResponse> places, String recommendId,
                           String reason) {

        List<String> ids() {
            return places.stream().map(ContentSummaryResponse::contentId).toList();
        }
    }

    /** 검증을 통과한 부품 하나. question은 strip한 AskDami 질문이다. */
    private record Accepted(String component, String question) {}

    /**
     * 부품을 검증해 A2UI 메시지 목록을 만든다. 상태에는 이번 턴 action과 동행 말이 이미 적용돼 있어야 한다.
     *
     * @return 남은 부품이 없으면 빈 목록, 있으면 {@code createSurface} 메시지 1개짜리 목록
     */
    public List<Map<String, Object>> assemble(List<ModelUiBlock> blocks, List<DamiPlace> places, DamiTripState state,
                                              DamiReadiness.Result readiness, StepUi stepUi) {
        if (blocks == null || blocks.isEmpty()) {
            return List.of();
        }
        boolean ready = readiness != null && readiness.readyToPlan();
        // contentId가 없는 장소는 카드로 가리킬 수 없고, 불변 Set·List가 null을 받지 않으므로 미리 뺀다.
        List<DamiPlace> cardPlaces = places == null ? List.of()
                : places.stream().filter(p -> p != null && p.content() != null
                        && p.content().contentId() != null && !p.content().contentId().isBlank()).toList();

        // PlaceCompare를 먼저 확정해야 목록 어디에 있든 장소카드에서 두 곳을 같은 결과로 뺄 수 있다.
        Compare compare = fitsStep(PLACE_COMPARE, stepUi) ? findCompare(blocks) : null;
        Selection selection = select(blocks, compare, cardPlaces, state, ready, stepUi);

        int dropped = selection.drops().values().stream().mapToInt(Integer::intValue).sum();
        if (dropped > 0) {
            log.info("담이 부품 {}개를 버렸습니다. reasons={}", dropped, selection.drops());
        }
        if (selection.accepted().isEmpty()) {
            return List.of();
        }
        return List.of(message(selection.accepted(), cardPlaces, compare, state, stepUi.askedNights()));
    }

    private static boolean fitsStep(String name, StepUi stepUi) {
        return switch (stepUi.step()) {
            case REGION, CLOSED -> PLACE_CARD.equals(name);
            case PLACES -> PLACE_CARD.equals(name) || PLACE_COMPARE.equals(name)
                    || ASK_DAMI.equals(name) && stepUi.allowAsk();
            case DATE -> DATE_PICKER.equals(name);
            case PLAN -> PLAN_PREVIEW.equals(name) || PRIMARY_BUTTON.equals(name);
        };
    }

    /** 고른 부품과 버린 이유 코드별 개수. */
    private record Selection(List<Accepted> accepted, Map<String, Integer> drops) {}

    /** 입력 순서대로 부품을 검사한다. compare가 null이면 두곳비교는 모두 버리고 장소카드에서 빼는 장소도 없다. */
    private static Selection select(List<ModelUiBlock> blocks, Compare compare, List<DamiPlace> cardPlaces,
                                    DamiTripState state, boolean ready, StepUi stepUi) {
        Set<String> comparedIds = compare == null ? Set.of() : Set.copyOf(compare.ids());
        Map<String, Integer> drops = new TreeMap<>();
        Map<String, Integer> passedByName = new LinkedHashMap<>();
        List<Accepted> accepted = new ArrayList<>();
        for (ModelUiBlock block : blocks) {
            String name = block == null || block.component() == null ? null : block.component().strip();
            if (name == null || !SELECTABLE.contains(name)) {
                drops.merge(DROP_UNKNOWN, 1, Integer::sum);
                continue;
            }
            if (!fitsStep(name, stepUi)) {
                drops.merge(DROP_WRONG_STEP, 1, Integer::sum);
                continue;
            }
            int allowed = ASK_DAMI.equals(name) ? MAX_ASK_DAMI : 1;
            if (passedByName.getOrDefault(name, 0) >= allowed) {
                drops.merge(DROP_DUPLICATE, 1, Integer::sum);
                continue;
            }
            String question = null;
            String reject = switch (name) {
                case PLACE_COMPARE -> compare != null && compare.block() == block ? null : DROP_INVALID;
                case PLACE_CARD -> cardPlaces.stream().map(p -> p.content().contentId())
                        .anyMatch(id -> !comparedIds.contains(id)) ? null : DROP_NO_PLACES;
                case DATE_PICKER -> state.hasTripDate() && !stepUi.dateChange() ? DROP_DATE_SET : null;
                case PLAN_PREVIEW, PRIMARY_BUTTON -> ready ? null : DROP_NOT_READY;
                case ASK_DAMI -> {
                    question = DamiText.oneLineOrNull(block.question(), MAX_QUESTION_LENGTH);
                    if (question == null) {
                        yield DROP_INVALID;
                    }
                    String asked = question;
                    yield accepted.stream().anyMatch(a -> asked.equals(a.question())) ? DROP_DUPLICATE : null;
                }
                default -> null;
            };
            if (reject != null) {
                drops.merge(reject, 1, Integer::sum);
                continue;
            }
            passedByName.merge(name, 1, Integer::sum);
            accepted.add(new Accepted(name, question));
        }
        // 장소를 보여 주는 답에는 묻기를 두지 않는다. 장소 부품이 뒤에 올 수 있어 다 고른 뒤에 뺀다.
        if (accepted.stream()
                .anyMatch(a -> PLACE_CARD.equals(a.component()) || PLACE_COMPARE.equals(a.component()))) {
            int before = accepted.size();
            accepted.removeIf(a -> ASK_DAMI.equals(a.component()));
            if (before > accepted.size()) {
                drops.merge(DROP_WRONG_STEP, before - accepted.size(), Integer::sum);
            }
        }
        return new Selection(List.copyOf(accepted), drops);
    }

    /**
     * 입력 순서대로 PlaceCompare 블록을 보고 처음으로 규칙을 통과한 것을 고른다. 장소는 한 번에 읽는다.
     * 통과한 것이 없으면 null이다.
     */
    private Compare findCompare(List<ModelUiBlock> blocks) {
        List<ModelUiBlock> candidates = new ArrayList<>();
        Set<String> ids = new LinkedHashSet<>();
        for (ModelUiBlock block : blocks) {
            if (block == null || block.component() == null || !PLACE_COMPARE.equals(block.component().strip())) {
                continue;
            }
            List<String> pair = validPair(block.contentIds());
            if (pair != null) {
                candidates.add(block);
                ids.addAll(pair);
            }
        }
        if (candidates.isEmpty()) {
            return null;
        }
        Map<String, TravelContent> byId = contentRepository.findAllById(List.copyOf(ids)).stream()
                .filter(Objects::nonNull)
                .collect(Collectors.toMap(TravelContent::getSourceContentId, Function.identity(), (a, b) -> a));
        for (ModelUiBlock block : candidates) {
            Compare compare = toCompare(block, validPair(block.contentIds()), byId);
            if (compare != null) {
                return compare;
            }
        }
        return null;
    }

    /** id가 정확히 2개이고 비어 있지 않으며 서로 다르면 strip한 두 id, 아니면 null. */
    private static List<String> validPair(List<String> contentIds) {
        if (contentIds == null || contentIds.size() != 2) {
            return null;
        }
        String first = contentIds.get(0);
        String second = contentIds.get(1);
        if (first == null || second == null || first.isBlank() || second.isBlank()) {
            return null;
        }
        first = first.strip();
        second = second.strip();
        return first.equals(second) ? null : List.of(first, second);
    }

    private static Compare toCompare(ModelUiBlock block, List<String> pair, Map<String, TravelContent> byId) {
        List<ContentSummaryResponse> summaries = new ArrayList<>();
        Region region = null;
        for (String id : pair) {
            TravelContent content = byId.get(id);
            if (content == null || content.getDataStatus() != DataStatus.ACTIVE) {
                return null;
            }
            Optional<ContentSummaryResponse> summary = ContentSummaries.fromEntity(content);
            if (summary.isEmpty()) {
                return null;
            }
            if (region != null && region != content.getRegion()) {
                return null;
            }
            region = content.getRegion();
            summaries.add(summary.get());
        }
        String reason = block.reason() == null ? null : block.reason().strip();
        if (reason != null && (reason.codePointCount(0, reason.length()) > MAX_REASON_LENGTH
                || DamiText.hasLineBreak(reason))) {
            return null;
        }
        if (reason != null && reason.isEmpty()) {
            reason = null;
        }
        String recommendId = block.recommendId() == null ? null : block.recommendId().strip();
        if (recommendId != null && !pair.contains(recommendId)) {
            recommendId = null;
        }
        return new Compare(block, List.copyOf(summaries), recommendId, reason);
    }

    private Map<String, Object> message(List<Accepted> accepted, List<DamiPlace> cardPlaces, Compare compare,
                                        DamiTripState state, Integer askedNights) {
        Set<String> comparedIds = compare == null ? Set.of() : Set.copyOf(compare.ids());
        List<Map<String, Object>> components = new ArrayList<>();
        List<String> children = new ArrayList<>();
        components.add(null); // root 자리. 자식 id를 다 매긴 뒤 채운다.
        boolean hasPlaceCard = false;
        boolean hasDatePicker = false;
        for (Accepted a : accepted) {
            String id = "c" + (children.size() + 1);
            children.add(id);
            components.add(component(id, a, compare));
            hasPlaceCard |= PLACE_CARD.equals(a.component());
            hasDatePicker |= DATE_PICKER.equals(a.component());
        }
        components.set(0, ordered("id", "root", "component", "Stack", "children", List.copyOf(children)));

        Map<String, Object> dataModel = new LinkedHashMap<>();
        Map<String, Object> tripModel = tripModel(state);
        if (hasDatePicker && !state.hasTripDate() && askedNights != null) {
            tripModel.put("nights", askedNights);
        }
        dataModel.put("trip", tripModel);
        Map<String, Object> placeData = new LinkedHashMap<>();
        if (hasPlaceCard) {
            List<String> placeList = new ArrayList<>();
            for (DamiPlace place : cardPlaces) {
                String id = place.content().contentId();
                if (!comparedIds.contains(id) && !placeData.containsKey(id)) {
                    placeList.add(id);
                    placeData.put(id, placeEntry(place.content(), place.reason() == null ? "" : place.reason()));
                }
            }
            dataModel.put("placeList", List.copyOf(placeList));
        }
        if (compare != null) {
            for (ContentSummaryResponse summary : compare.places()) {
                placeData.put(summary.contentId(), placeEntry(summary, ""));
            }
        }
        dataModel.put("places", placeData);
        if (compare != null) {
            dataModel.put("compare", compareFacts(compare.ids()));
        }

        Map<String, Object> surface = new LinkedHashMap<>();
        surface.put("surfaceId", surfaceIds.get());
        surface.put("catalogId", CATALOG_ID);
        surface.put("components", components);
        surface.put("dataModel", dataModel);
        Map<String, Object> message = new LinkedHashMap<>();
        message.put("version", VERSION);
        message.put("createSurface", surface);
        return message;
    }

    private static Map<String, Object> component(String id, Accepted accepted, Compare compare) {
        Map<String, Object> c = ordered("id", id, "component", accepted.component());
        switch (accepted.component()) {
            case PLACE_CARD -> {
                c.put("places", path("/placeList"));
                c.put("addAction", event("add_place"));
                c.put("addAllAction", event("add_all"));
                c.put("planAction", event("make_plan"));
            }
            case DATE_PICKER -> {
                c.put("startDate", path("/trip/startDate"));
                c.put("nights", path("/trip/nights"));
                c.put("action", event("set_trip_date"));
            }
            case PLACE_COMPARE -> {
                c.put("placeIds", compare.ids());
                c.put("facts", path("/compare"));
                c.put("addAction", event("add_place"));
                if (compare.recommendId() != null) {
                    c.put("recommendId", compare.recommendId());
                }
                if (compare.reason() != null) {
                    c.put("reason", compare.reason());
                }
            }
            case PLAN_PREVIEW -> c.put("trip", path("/trip"));
            case ASK_DAMI -> {
                c.put("question", accepted.question());
                Map<String, Object> event = ordered("name", "ask_dami", "userMessage", accepted.question());
                c.put("action", Map.of("event", event));
            }
            case PRIMARY_BUTTON -> {
                c.put("intent", "MAKE_PLAN");
                c.put("action", event("make_plan"));
            }
            default -> throw new IllegalStateException("검증을 통과할 수 없는 부품입니다: " + accepted.component());
        }
        return c;
    }

    /** 비교 줄은 두 장소의 상세(휴무일)와 검수 특성을 한 번씩만 읽어 만든다. */
    private Map<String, Object> compareFacts(List<String> ids) {
        Map<String, String> restDates = new LinkedHashMap<>();
        for (ContentDetail detail : detailRepository.findAllById(ids)) {
            if (detail != null && detail.getSourceContentId() != null) {
                restDates.put(detail.getSourceContentId(), detail.getRestDate());
            }
        }
        Map<String, ContentTraits> traits = traitService.findTraits(ids);
        Map<String, Object> facts = new LinkedHashMap<>();
        for (String id : ids) {
            facts.put(id, DamiCompareFacts.of(restDates.get(id), traits == null ? null : traits.get(id)));
        }
        return facts;
    }

    private static Map<String, Object> placeEntry(ContentSummaryResponse content, String reason) {
        return ordered("content", content, "reason", reason);
    }

    private static Map<String, Object> path(String pointer) {
        return Map.of("@path", pointer);
    }

    private static Map<String, Object> event(String name) {
        return Map.of("event", Map.of("name", name));
    }

    private static Map<String, Object> ordered(Object... keyValues) {
        Map<String, Object> map = new LinkedHashMap<>();
        for (int i = 0; i < keyValues.length; i += 2) {
            map.put((String) keyValues[i], keyValues[i + 1]);
        }
        return map;
    }

    private static Map<String, Object> tripModel(DamiTripState state) {
        Map<String, Object> trip = new LinkedHashMap<>();
        trip.put("region", state.region());
        boolean hasDate = state.hasTripDate();
        trip.put("startDate", hasDate ? state.startDate().format(DateTimeFormatter.ISO_LOCAL_DATE) : null);
        trip.put("nights", hasDate ? state.nights() : null);
        trip.put("companion", state.companion() == null ? null : state.companion().name());
        trip.put("travelModes", state.travelModes() == null ? null
                : state.travelModes().stream().filter(Objects::nonNull).map(TravelMode::name).toList());
        return trip;
    }
}
