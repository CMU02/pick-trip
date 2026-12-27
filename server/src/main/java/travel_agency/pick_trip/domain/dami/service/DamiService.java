package travel_agency.pick_trip.domain.dami.service;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.Collections;
import java.util.EnumSet;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.Stream;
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
import travel_agency.pick_trip.domain.dami.closed.DamiClosedDays;
import travel_agency.pick_trip.domain.dami.closed.DamiClosedDays.PlaceDays;
import travel_agency.pick_trip.domain.dami.closed.DamiClosedDays.Status;
import travel_agency.pick_trip.domain.dami.closed.DamiClosedNotice;
import travel_agency.pick_trip.domain.dami.closed.TripPeriod;
import travel_agency.pick_trip.domain.dami.dto.request.DamiMapView;
import travel_agency.pick_trip.domain.dami.dto.request.DamiMessageRequest;
import travel_agency.pick_trip.domain.dami.dto.response.DamiAction;
import travel_agency.pick_trip.domain.dami.dto.response.DamiActionType;
import travel_agency.pick_trip.domain.dami.dto.response.DamiCondition;
import travel_agency.pick_trip.domain.dami.dto.response.DamiMessageResponse;
import travel_agency.pick_trip.domain.dami.dto.response.DamiMood;
import travel_agency.pick_trip.domain.dami.dto.response.DamiPlace;
import travel_agency.pick_trip.domain.dami.dto.response.DamiStep;
import travel_agency.pick_trip.domain.dami.ui.DamiUiAssembler;
import travel_agency.pick_trip.domain.dami.ui.DamiUiAssembler.StepUi;
import travel_agency.pick_trip.domain.recommendation.service.MapBounds;
import travel_agency.pick_trip.domain.recommendation.service.RecommendationService;
import travel_agency.pick_trip.gloal.error.ErrorCode;
import travel_agency.pick_trip.gloal.error.exception.DamiException;
import travel_agency.pick_trip.infra.ai.dami.DamiAiClient;
import travel_agency.pick_trip.infra.ai.dami.DamiAiClient.ClosedInfo;
import travel_agency.pick_trip.infra.ai.dami.DamiModelReply;
import travel_agency.pick_trip.infra.ai.dami.DamiModelReply.ModelAction;
import travel_agency.pick_trip.infra.ai.dami.DamiModelReply.ModelCondition;
import travel_agency.pick_trip.infra.ai.dami.DamiModelReply.ModelPlace;
import travel_agency.pick_trip.infra.ai.dami.DamiModelReply.ModelUiBlock;
import travel_agency.pick_trip.infra.ai.dami.DamiProperties;

/**
 * 담이 한 턴: 하루 제한 → 휴무 계산 → 모델 호출 → 장소 카드 채우기 → action 검증 → 적용 뒤 휴무 → 단계 결정
 * → 단계에 맞는 장소·칩·말 고르기 → (지원 앱만) 여행 부품 조립.
 * 모델 호출이 길어 DB 연결을 잡고 있지 않도록 트랜잭션을 걸지 않는다.
 */
@Slf4j
@Service
public class DamiService {

    private static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");
    private static final int MAX_TOOL_CALLS = 6;
    private static final int MAX_PLACES = 12;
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
    private final DamiClosedDays closedDays;
    private final boolean uiEnabled;
    private final Duration turnTimeout;
    private final Clock clock;

    @Autowired
    public DamiService(DamiAiClient aiClient, DamiActionValidator validator, DamiUsageLimiter limiter,
                       TravelContentRepository contentRepository, RecommendationService recommendationService,
                       ContentDetailRepository detailRepository, ContentTraitService traitService,
                       DamiUiAssembler uiAssembler, DamiClosedDays closedDays, DamiProperties properties) {
        this(aiClient, validator, limiter, contentRepository, recommendationService, detailRepository, traitService,
                uiAssembler, closedDays, properties.uiEnabled(), properties.turnTimeout(), Clock.system(SEOUL));
    }

    public DamiService(DamiAiClient aiClient, DamiActionValidator validator, DamiUsageLimiter limiter,
                       TravelContentRepository contentRepository, RecommendationService recommendationService,
                       ContentDetailRepository detailRepository, ContentTraitService traitService,
                       DamiUiAssembler uiAssembler, DamiClosedDays closedDays, boolean uiEnabled,
                       Duration turnTimeout, Clock clock) {
        this.aiClient = aiClient;
        this.validator = validator;
        this.limiter = limiter;
        this.contentRepository = contentRepository;
        this.recommendationService = recommendationService;
        this.detailRepository = detailRepository;
        this.traitService = traitService;
        this.uiAssembler = uiAssembler;
        this.closedDays = closedDays;
        this.uiEnabled = uiEnabled;
        this.turnTimeout = turnTimeout;
        this.clock = clock;
    }

    public DamiMessageResponse reply(DamiMessageRequest request, UUID userId, String deviceId) {
        limiter.acquire(limitKey(userId, deviceId));
        MapBounds mapBounds = Optional.ofNullable(request.mapView()).flatMap(DamiMapView::toBounds).orElse(null);
        DamiMessageRequest req = normalized(request, mapBounds != null);

        TripPeriod period = req.trip().tripDate() == null ? null
                : TripPeriod.of(req.trip().tripDate().startDate(), req.trip().tripDate().nights());
        Set<String> basketBefore = DamiReadiness.basketAfter(req.trip(), List.of());
        ClosedInfo closedInfo = new ClosedInfo(period, checkClosed(basketBefore, period));
        Instant deadline = turnTimeout == null ? Instant.MAX : clock.instant().plus(turnTimeout);
        DamiTools tools = new DamiTools(recommendationService, detailRepository, contentRepository, traitService,
                MAX_TOOL_CALLS, clock, deadline, mapBounds, closedDays, period);
        // 설정이 켜져 있고 앱이 이 카탈로그를 그릴 수 있다고 알린 요청에만 부품을 고르게 한다.
        boolean withUi = uiEnabled && req.supportsCatalog(DamiUiAssembler.CATALOG_ID);
        DamiModelReply reply = aiClient.reply(req, tools, withUi, closedInfo);
        if (reply == null || !StringUtils.hasText(reply.text())) {
            throw new DamiException(ErrorCode.DAMI_PROVIDER_FAILED);
        }

        List<DamiPlace> cards = toCards(reply.places());
        List<ModelAction> modelActions = reply.actions() == null ? List.of()
                : reply.actions().stream().filter(Objects::nonNull).toList();
        Set<String> chosenParts = chosenParts(reply.ui());
        // 모델 전용 action 을 공개 타입으로 바꾼다. 알 수 없는 동행 값처럼 바꿀 수 없는 것은 여기서 빠진다.
        // 틀린 날짜와 지역은 사용자가 말한 값으로 채워, 뒤의 단계와 휴무가 바르게 낸 경우와 같게 한다.
        List<DamiAction> proposed = DamiSpokenTrip.complete(req, reply.text(), chosenParts,
                modelActions.stream().map(ModelAction::toAction).filter(Objects::nonNull).toList(), cards);
        List<DamiAction> actions = validator.validate(proposed, req.trip(), req.today());
        DamiReadiness.Result readiness = DamiReadiness.compute(req.trip(), actions);
        String replyNote = DamiText.oneLineOrNull(reply.companionNote(), MAX_COMPANION_NOTE_LENGTH);
        DamiTripState state = DamiTripState.of(req.trip(), actions, replyNote);

        // 이번 턴에 날짜나 바구니가 바뀌었을 수 있어 적용한 뒤의 값으로 휴무를 다시 본다.
        Set<String> basket = DamiReadiness.basketAfter(req.trip(), actions);
        TripPeriod newPeriod = TripPeriod.of(state.startDate(), state.nights());
        // 바뀐 것이 없으면 다시 읽지 않는다. 비어 있으면 처음에 못 읽은 것일 수 있다.
        boolean sameTrip = Objects.equals(period, newPeriod) && basketBefore.equals(basket);
        List<PlaceDays> basketDays = sameTrip && !closedInfo.places().isEmpty() ? closedInfo.places()
                : checkClosed(basket, newPeriod);
        // 모델은 이번 턴에 바뀐 기간이나 새로 담긴 곳의 휴무를 모르고 답했다.
        List<PlaceDays> unknownToModel = !Objects.equals(period, newPeriod) ? basketDays
                : basketDays.stream().filter(place -> !basketBefore.contains(place.contentId())).toList();
        List<PlaceDays> closed = allClosed(basketDays);
        Set<String> closedBefore = allClosed(closedInfo.places()).stream().map(PlaceDays::contentId)
                .collect(Collectors.toSet());
        Set<String> newlyClosed = closed.stream().filter(place -> !closedBefore.contains(place.contentId()))
                .map(PlaceDays::title).collect(Collectors.toSet());
        Set<DamiActionType> proposedTypes = types(Stream.concat(modelActions.stream().map(ModelAction::type),
                proposed.stream().map(DamiAction::type)));
        Set<DamiActionType> actionTypes = types(actions.stream().map(DamiAction::type));
        DamiClosure closure = DamiClosure.of(closed.stream().map(PlaceDays::title).toList(), newlyClosed, newPeriod,
                req.history(), req.message(), reply.text(), chosenParts, proposedTypes);
        DamiStepResolver.Input stepInput = new DamiStepResolver.Input(req.message(), state.region() != null,
                state.hasTripDate(), basket, cards.stream().map(DamiService::idOf).toList(), actionTypes, chosenParts,
                closure.pending(), closure.keptNow());
        Set<String> notAdded = notAdded(proposed, basket);
        boolean swapFailed = swapFailed(proposedTypes, actionTypes, proposed, notAdded);
        DamiStep step = DamiStepResolver.resolve(stepInput);
        // 바꾸지 못한 답은 다른 곳을 찾을지 묻는다. 그 아래에 달력이나 일정 만들기가 붙지 않게 장소를 고르는 단계에 머문다.
        if (swapFailed && (step == DamiStep.DATE || step == DamiStep.PLAN)) {
            step = closure.pending() ? DamiStep.CLOSED : DamiStep.PLACES;
        }
        List<DamiPlace> places = placesFor(step, cards, newPeriod, swapFailed ? notAdded : Set.of());
        boolean canDecide = DamiTurnWords.canDecide(basket, places, state.region());
        boolean hasSwap = places.stream().anyMatch(place -> !basket.contains(idOf(place)));
        // 바꾸지 못했으면 모델의 말을 버리므로 그 말에 딸린 제안과 묻기 부품도 쓰지 않는다.
        List<String> suggestions = DamiTurnWords.suggestions(swapFailed ? List.of() : reply.suggestions(), step,
                canDecide, !places.isEmpty(), hasSwap);
        if (swapFailed && suggestions.isEmpty()) {
            suggestions = List.of(DamiTurnWords.MORE_PLACES);
        }
        List<Map<String, Object>> a2ui = withUi
                ? assembleUi(blocksFor(step, reply.ui(), chosenParts), places, state, readiness,
                        new StepUi(step, DamiSpokenTrip.nights(req, proposed), DamiStepResolver.isDateChange(stepInput),
                                !canDecide && !swapFailed))
                : List.of();
        // 묻기 부품과 제안 칩은 둘 다 문장을 보내는 같은 동작이라, 묻기 부품이 남으면 칩을 비운다.
        if (hasAskDami(a2ui)) {
            suggestions = List.of();
        }
        DamiTurnWords.Text text = DamiTurnWords.text(reply.text(), step, closure, swapFailed,
                !Collections.disjoint(actionTypes, DamiClosure.TRIP_CHANGES),
                DamiClosedNotice.partlyClosed(unknownToModel),
                Stream.concat(basketDays.stream().map(PlaceDays::title), cards.stream().map(p -> p.content().title()))
                        .toList());
        DamiMood mood = text.replaced() ? DamiMood.sad : reply.mood() == null ? DamiMood.neutral : reply.mood();
        log.info("담이 턴 step={} toolCalls={}", step, tools.callCount());
        return new DamiMessageResponse(text.value(), mood, places, actions, suggestions,
                readiness.missing(), readiness.readyToPlan(), a2ui,
                conditions(reply.conditions(), places, tools.nearMapIds(), state),
                state.companion() == null ? replyNote : null, step);
    }

    private static String idOf(DamiPlace place) {
        return place.content().contentId();
    }

    private static Set<DamiActionType> types(Stream<DamiActionType> types) {
        return types.filter(Objects::nonNull)
                .collect(Collectors.toCollection(() -> EnumSet.noneOf(DamiActionType.class)));
    }

    private static Set<String> chosenParts(List<ModelUiBlock> blocks) {
        return blocks == null ? Set.of() : blocks.stream().filter(Objects::nonNull).map(ModelUiBlock::component)
                .filter(Objects::nonNull).map(String::strip).collect(Collectors.toSet());
    }

    /**
     * 기간을 모르면 빈 목록.
     * 휴무를 못 읽어도 이미 쓴 하루 횟수를 버리지 않게 쉬는 곳이 없는 것으로 답한다.
     */
    private List<PlaceDays> checkClosed(Set<String> contentIds, TripPeriod period) {
        if (period == null) {
            return List.of();
        }
        try {
            return closedDays.check(contentIds, period);
        } catch (RuntimeException e) {
            log.warn("담이 휴무 확인 실패, 쉬는 곳이 없는 것으로 응답: {}", e.getClass().getName());
            return List.of();
        }
    }

    private static List<PlaceDays> allClosed(List<PlaceDays> places) {
        return places.stream().filter(place -> place.status() == Status.ALL_CLOSED).toList();
    }

    /** 담으려 했지만 바구니에 들어가지 않은 장소. */
    private static Set<String> notAdded(List<DamiAction> proposed, Set<String> basket) {
        return proposed.stream().filter(a -> a.type() == DamiActionType.ADD_PLACES && a.contentIds() != null)
                .flatMap(a -> a.contentIds().stream()).filter(id -> id != null && !basket.contains(id))
                .collect(Collectors.toSet());
    }

    /** 바꾸려 했는데 빼지도 담지도 못했는지. 담으려던 곳이 모두 이미 바구니에 있으면 모델이 끝난 일을 되풀이한 것이다. */
    private static boolean swapFailed(Set<DamiActionType> proposedTypes, Set<DamiActionType> actionTypes,
                                      List<DamiAction> proposed, Set<String> notAdded) {
        Set<DamiActionType> swap = EnumSet.of(DamiActionType.REMOVE_PLACE, DamiActionType.ADD_PLACES);
        boolean nothingToAdd = proposed.stream().noneMatch(a -> a.type() == DamiActionType.ADD_PLACES
                && a.contentIds() != null && !a.contentIds().isEmpty());
        return proposedTypes.containsAll(swap) && Collections.disjoint(actionTypes, swap)
                && (nothingToAdd || !notAdded.isEmpty());
    }

    /** 앱과 웹은 부품에 없는 장소를 카드로 다시 그리므로, 이 단계에서 보여 주지 않을 장소는 응답에서도 뺀다. */
    private List<DamiPlace> placesFor(DamiStep step, List<DamiPlace> cards, TripPeriod period, Set<String> notAdded) {
        if (step == DamiStep.DATE || step == DamiStep.PLAN) {
            return List.of();
        }
        Set<String> hidden = new HashSet<>(notAdded);
        if (step == DamiStep.CLOSED) {
            allClosed(checkClosed(cards.stream().map(DamiService::idOf).collect(Collectors.toSet()), period))
                    .forEach(place -> hidden.add(place.contentId()));
        }
        return cards.stream().filter(place -> !hidden.contains(idOf(place))).toList();
    }

    /** 날짜 단계인데 모델이 달력을 빠뜨렸으면 넣는다. 그 밖에 빠진 부품은 채우지 않는다. */
    private static List<ModelUiBlock> blocksFor(DamiStep step, List<ModelUiBlock> blocks, Set<String> chosenParts) {
        if (step != DamiStep.DATE || chosenParts.contains(DamiUiAssembler.DATE_PICKER)) {
            return blocks;
        }
        return List.of(new ModelUiBlock(DamiUiAssembler.DATE_PICKER, null, null, null, null));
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
    private List<Map<String, Object>> assembleUi(List<ModelUiBlock> blocks, List<DamiPlace> places,
                                                 DamiTripState state, DamiReadiness.Result readiness, StepUi stepUi) {
        try {
            List<Map<String, Object>> a2ui = uiAssembler.assemble(blocks, places, state, readiness, stepUi);
            return a2ui == null ? List.of() : a2ui;
        } catch (RuntimeException e) {
            log.warn("담이 부품 조립 실패, 부품 없이 응답: {}", e.getClass().getName());
            return List.of();
        }
    }

    /** createSurface.components 에 담이에게묻기 부품이 있는지. */
    private static boolean hasAskDami(List<Map<String, Object>> a2ui) {
        if (a2ui == null) {
            return false;
        }
        for (Map<String, Object> message : a2ui) {
            if (message != null && message.get("createSurface") instanceof Map<?, ?> surface
                    && surface.get("components") instanceof List<?> components) {
                for (Object component : components) {
                    if (component instanceof Map<?, ?> c && DamiUiAssembler.ASK_DAMI.equals(c.get("component"))) {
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
