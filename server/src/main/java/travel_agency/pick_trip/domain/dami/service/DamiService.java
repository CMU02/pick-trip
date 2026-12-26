package travel_agency.pick_trip.domain.dami.service;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.EnumSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;
import travel_agency.pick_trip.domain.content.entity.DataStatus;
import travel_agency.pick_trip.domain.content.entity.TravelContent;
import travel_agency.pick_trip.domain.content.repository.ContentDetailRepository;
import travel_agency.pick_trip.domain.content.repository.TravelContentRepository;
import travel_agency.pick_trip.domain.content.service.ContentSummaries;
import travel_agency.pick_trip.domain.content.service.ContentTraitService;
import travel_agency.pick_trip.domain.dami.dto.request.DamiMapView;
import travel_agency.pick_trip.domain.dami.dto.request.DamiMessageRequest;
import travel_agency.pick_trip.domain.dami.dto.response.DamiAction;
import travel_agency.pick_trip.domain.dami.dto.response.DamiCondition;
import travel_agency.pick_trip.domain.dami.dto.response.DamiMessageResponse;
import travel_agency.pick_trip.domain.dami.dto.response.DamiMood;
import travel_agency.pick_trip.domain.dami.dto.response.DamiPlace;
import travel_agency.pick_trip.domain.dami.ui.DamiUiAssembler;
import travel_agency.pick_trip.domain.recommendation.service.MapBounds;
import travel_agency.pick_trip.domain.recommendation.service.RecommendationService;
import travel_agency.pick_trip.gloal.error.ErrorCode;
import travel_agency.pick_trip.gloal.error.exception.DamiException;
import travel_agency.pick_trip.infra.ai.dami.DamiAiClient;
import travel_agency.pick_trip.infra.ai.dami.DamiModelReply;
import travel_agency.pick_trip.infra.ai.dami.DamiModelReply.ModelAction;
import travel_agency.pick_trip.infra.ai.dami.DamiModelReply.ModelCondition;
import travel_agency.pick_trip.infra.ai.dami.DamiModelReply.ModelPlace;
import travel_agency.pick_trip.infra.ai.dami.DamiProperties;

/**
 * 담이 한 턴: 하루 제한 → 모델 호출 → 장소 카드 채우기 → action 검증 → 준비 상태 → (지원 앱만) 여행 부품 조립.
 * 모델 호출이 길어 DB 연결을 잡고 있지 않도록 트랜잭션을 걸지 않는다.
 */
@Slf4j
@Service
public class DamiService {

    private static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");
    private static final int MAX_TOOL_CALLS = 6;
    private static final int MAX_PLACES = 12;
    private static final int MAX_SUGGESTIONS = 3;
    private static final int MAX_DEVICE_ID_LENGTH = 64;
    private static final int MAX_COMPANION_NOTE_LENGTH = 20;

    private final DamiAiClient aiClient;
    private final DamiActionValidator validator;
    private final DamiUsageLimiter limiter;
    private final TravelContentRepository contentRepository;
    private final RecommendationService recommendationService;
    private final ContentDetailRepository detailRepository;
    private final ContentTraitService traitService;
    private final DamiUiAssembler uiAssembler;
    private final boolean uiEnabled;
    private final Duration turnTimeout;
    private final Clock clock;

    @Autowired
    public DamiService(DamiAiClient aiClient, DamiActionValidator validator, DamiUsageLimiter limiter,
                       TravelContentRepository contentRepository, RecommendationService recommendationService,
                       ContentDetailRepository detailRepository, ContentTraitService traitService,
                       DamiUiAssembler uiAssembler, DamiProperties properties) {
        this(aiClient, validator, limiter, contentRepository, recommendationService, detailRepository, traitService,
                uiAssembler, properties.uiEnabled(), properties.turnTimeout(), Clock.system(SEOUL));
    }

    public DamiService(DamiAiClient aiClient, DamiActionValidator validator, DamiUsageLimiter limiter,
                       TravelContentRepository contentRepository, RecommendationService recommendationService,
                       ContentDetailRepository detailRepository, ContentTraitService traitService,
                       DamiUiAssembler uiAssembler, boolean uiEnabled, Duration turnTimeout, Clock clock) {
        this.aiClient = aiClient;
        this.validator = validator;
        this.limiter = limiter;
        this.contentRepository = contentRepository;
        this.recommendationService = recommendationService;
        this.detailRepository = detailRepository;
        this.traitService = traitService;
        this.uiAssembler = uiAssembler;
        this.uiEnabled = uiEnabled;
        this.turnTimeout = turnTimeout;
        this.clock = clock;
    }

    public DamiMessageResponse reply(DamiMessageRequest request, UUID userId, String deviceId) {
        limiter.acquire(limitKey(userId, deviceId));
        MapBounds mapBounds = Optional.ofNullable(request.mapView()).flatMap(DamiMapView::toBounds).orElse(null);
        DamiMessageRequest req = normalized(request, mapBounds != null);

        Instant deadline = turnTimeout == null ? Instant.MAX : clock.instant().plus(turnTimeout);
        DamiTools tools = new DamiTools(recommendationService, detailRepository, contentRepository, traitService,
                MAX_TOOL_CALLS, clock, deadline, mapBounds);
        // 설정이 켜져 있고 앱이 이 카탈로그를 그릴 수 있다고 알린 요청에만 부품을 고르게 한다.
        boolean withUi = uiEnabled && req.supportsCatalog(DamiUiAssembler.CATALOG_ID);
        DamiModelReply reply = aiClient.reply(req, tools, withUi);
        if (reply == null || !StringUtils.hasText(reply.text())) {
            throw new DamiException(ErrorCode.DAMI_PROVIDER_FAILED);
        }

        List<DamiPlace> places = toCards(reply.places());
        // 모델 전용 action 을 공개 타입으로 바꾼다. 알 수 없는 동행 값처럼 바꿀 수 없는 것은 여기서 빠진다.
        List<DamiAction> proposed = reply.actions() == null ? List.of()
                : reply.actions().stream().filter(Objects::nonNull).map(ModelAction::toAction)
                        .filter(Objects::nonNull).toList();
        List<DamiAction> actions = validator.validate(proposed, req.trip(), req.today());
        DamiReadiness.Result readiness = DamiReadiness.compute(req.trip(), actions);
        String replyNote = DamiText.oneLineOrNull(reply.companionNote(), MAX_COMPANION_NOTE_LENGTH);
        DamiTripState state = DamiTripState.of(req.trip(), actions, replyNote);
        List<String> suggestions = reply.suggestions() == null ? List.of()
                : reply.suggestions().stream().filter(StringUtils::hasText).map(String::strip).distinct()
                        .limit(MAX_SUGGESTIONS).toList();
        List<Map<String, Object>> a2ui = withUi ? assembleUi(reply, places, state, readiness) : List.of();
        // 묻기 부품과 제안 칩은 둘 다 문장을 보내는 같은 동작이라, 묻기 부품이 남으면 칩을 비운다.
        if (hasAskDami(a2ui)) {
            suggestions = List.of();
        }
        DamiMood mood = reply.mood() == null ? DamiMood.neutral : reply.mood();
        return new DamiMessageResponse(reply.text(), mood, places, actions, suggestions,
                readiness.missing(), readiness.readyToPlan(), a2ui,
                conditions(reply.conditions(), places, tools.nearMapIds(), state),
                state.companion() == null ? replyNote : null);
    }

    /**
     * 조건은 장소를 고를 때 쓴 것이라 장소가 없는 답에는 없다.
     * 지도 범위·지역은 실제로 찾은 장소로 서버가 정하고, 나머지는 모델이 고른 것 중 지금 상태에 값이 있는 것만 남긴다.
     */
    private static List<DamiCondition> conditions(List<ModelCondition> chosen, List<DamiPlace> places,
                                                  Set<String> nearMapIds, DamiTripState state) {
        if (places.isEmpty()) {
            return List.of();
        }
        // EnumSet 은 선언 순서(=화면 순서)로 돈다.
        Set<DamiCondition> used = EnumSet.noneOf(DamiCondition.class);
        // 지도 밖 장소가 섞였는데 "근처에서 골랐다"고 하지 않는다.
        if (places.stream().allMatch(p -> nearMapIds.contains(p.content().contentId()))) {
            used.add(DamiCondition.MAP_AREA);
        } else if (places.stream().allMatch(p -> p.content().region().equals(state.region()))) {
            // 다른 지역 장소를 답했으면 "하동 전체에서 골랐다"는 말이 틀리므로 넣지 않는다.
            used.add(DamiCondition.REGION);
        }
        if (chosen != null) {
            chosen.stream().filter(Objects::nonNull).map(ModelCondition::toCondition)
                    .filter(c -> hasValue(c, state)).forEach(used::add);
        }
        return List.copyOf(used);
    }

    private static boolean hasValue(DamiCondition condition, DamiTripState state) {
        return switch (condition) {
            case TRIP_DATE -> state.hasTripDate();
            case COMPANION -> state.hasCompanion();
            case TRAVEL_MODES -> state.travelModes() != null && !state.travelModes().isEmpty();
            case STYLES -> state.styles() != null && !state.styles().isEmpty();
            case MAP_AREA, REGION -> false;
        };
    }

    /**
     * 부품은 덧붙이는 화면이라, 조립 중 DB 조회 등이 실패해도 이미 쓴 하루 횟수와 모델 답을 버리지 않고 부품 없이 답한다.
     * 로그에는 모델이 쓴 문장이 섞이지 않도록 예외 종류만 남긴다.
     */
    private List<Map<String, Object>> assembleUi(DamiModelReply reply, List<DamiPlace> places, DamiTripState state,
                                                 DamiReadiness.Result readiness) {
        try {
            List<Map<String, Object>> a2ui = uiAssembler.assemble(reply.ui(), places, state, readiness);
            return a2ui == null ? List.of() : a2ui;
        } catch (RuntimeException e) {
            log.warn("담이 부품 조립 실패, 부품 없이 응답: {}", e.getClass().getName());
            return List.of();
        }
    }

    /** createSurface.components 에 AskDami 부품이 있는지. */
    private static boolean hasAskDami(List<Map<String, Object>> a2ui) {
        if (a2ui == null) {
            return false;
        }
        for (Map<String, Object> message : a2ui) {
            if (message != null && message.get("createSurface") instanceof Map<?, ?> surface
                    && surface.get("components") instanceof List<?> components) {
                for (Object component : components) {
                    if (component instanceof Map<?, ?> c && "AskDami".equals(c.get("component"))) {
                        return true;
                    }
                }
            }
        }
        return false;
    }

    private static String limitKey(UUID userId, String deviceId) {
        if (userId != null) {
            return "u:" + userId;
        }
        if (!StringUtils.hasText(deviceId) || deviceId.length() > MAX_DEVICE_ID_LENGTH) {
            throw new DamiException(ErrorCode.DAMI_DEVICE_ID_REQUIRED);
        }
        return "d:" + deviceId;
    }

    /**
     * 클라이언트 날짜로 과거 시작일 검증을 피하지 못하게, 하루 넘게 어긋나면 서버(서울) 날짜를 쓴다.
     * 쓸 수 없는 지도 범위는 지워서 모델에게 지도를 보고 있다고 알리지 않는다.
     */
    private DamiMessageRequest normalized(DamiMessageRequest request, boolean mapUsable) {
        LocalDate serverToday = LocalDate.now(clock.withZone(SEOUL));
        boolean todayUsable = request.today() != null
                && Math.abs(ChronoUnit.DAYS.between(serverToday, request.today())) <= 1;
        return new DamiMessageRequest(request.message(), request.history(), request.trip(),
                todayUsable ? request.today() : serverToday, request.supportedCatalogIds(),
                mapUsable ? request.mapView() : null);
    }

    /** 모델이 고른 순서·이유를 지키되, DB에 있고 활성이며 카드로 만들 수 있는 장소만 남긴다. */
    private List<DamiPlace> toCards(List<ModelPlace> modelPlaces) {
        if (modelPlaces == null) {
            return List.of();
        }
        Map<String, String> reasons = new LinkedHashMap<>();
        for (ModelPlace p : modelPlaces) {
            if (p != null && StringUtils.hasText(p.contentId())) {
                reasons.putIfAbsent(p.contentId().strip(), p.reason() == null ? "" : p.reason());
            }
        }
        if (reasons.isEmpty()) {
            return List.of();
        }
        Map<String, TravelContent> byId = contentRepository.findAllById(List.copyOf(reasons.keySet())).stream()
                .collect(Collectors.toMap(TravelContent::getSourceContentId, Function.identity(), (a, b) -> a));
        return reasons.entrySet().stream()
                .map(e -> Optional.ofNullable(byId.get(e.getKey()))
                        .filter(c -> c.getDataStatus() == DataStatus.ACTIVE)
                        .flatMap(ContentSummaries::fromEntity)
                        .map(summary -> new DamiPlace(summary, e.getValue())))
                .flatMap(Optional::stream)
                .limit(MAX_PLACES)
                .toList();
    }
}
