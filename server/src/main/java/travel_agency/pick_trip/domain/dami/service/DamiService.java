package travel_agency.pick_trip.domain.dami.service;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;
import travel_agency.pick_trip.domain.content.entity.DataStatus;
import travel_agency.pick_trip.domain.content.entity.TravelContent;
import travel_agency.pick_trip.domain.content.repository.ContentDetailRepository;
import travel_agency.pick_trip.domain.content.repository.TravelContentRepository;
import travel_agency.pick_trip.domain.content.service.ContentSummaries;
import travel_agency.pick_trip.domain.content.service.ContentTraitService;
import travel_agency.pick_trip.domain.dami.dto.request.DamiMessageRequest;
import travel_agency.pick_trip.domain.dami.dto.response.DamiAction;
import travel_agency.pick_trip.domain.dami.dto.response.DamiMessageResponse;
import travel_agency.pick_trip.domain.dami.dto.response.DamiMood;
import travel_agency.pick_trip.domain.dami.dto.response.DamiPlace;
import travel_agency.pick_trip.domain.recommendation.service.RecommendationService;
import travel_agency.pick_trip.gloal.error.ErrorCode;
import travel_agency.pick_trip.gloal.error.exception.DamiException;
import travel_agency.pick_trip.infra.ai.dami.DamiAiClient;
import travel_agency.pick_trip.infra.ai.dami.DamiModelReply;
import travel_agency.pick_trip.infra.ai.dami.DamiModelReply.ModelAction;
import travel_agency.pick_trip.infra.ai.dami.DamiModelReply.ModelPlace;
import travel_agency.pick_trip.infra.ai.dami.DamiProperties;

/**
 * 담이 한 턴: 하루 제한 → 모델 호출 → 장소 카드 채우기 → action 검증 → 준비 상태.
 * 모델 호출이 길어 DB 연결을 잡고 있지 않도록 트랜잭션을 걸지 않는다.
 */
@Service
public class DamiService {

    private static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");
    private static final int MAX_TOOL_CALLS = 6;
    private static final int MAX_PLACES = 12;
    private static final int MAX_SUGGESTIONS = 3;
    private static final int MAX_DEVICE_ID_LENGTH = 64;

    private final DamiAiClient aiClient;
    private final DamiActionValidator validator;
    private final DamiUsageLimiter limiter;
    private final TravelContentRepository contentRepository;
    private final RecommendationService recommendationService;
    private final ContentDetailRepository detailRepository;
    private final ContentTraitService traitService;
    private final Duration turnTimeout;
    private final Clock clock;

    @Autowired
    public DamiService(DamiAiClient aiClient, DamiActionValidator validator, DamiUsageLimiter limiter,
                       TravelContentRepository contentRepository, RecommendationService recommendationService,
                       ContentDetailRepository detailRepository, ContentTraitService traitService,
                       DamiProperties properties) {
        this(aiClient, validator, limiter, contentRepository, recommendationService, detailRepository, traitService,
                properties.turnTimeout(), Clock.system(SEOUL));
    }

    public DamiService(DamiAiClient aiClient, DamiActionValidator validator, DamiUsageLimiter limiter,
                       TravelContentRepository contentRepository, RecommendationService recommendationService,
                       ContentDetailRepository detailRepository, ContentTraitService traitService,
                       Duration turnTimeout, Clock clock) {
        this.aiClient = aiClient;
        this.validator = validator;
        this.limiter = limiter;
        this.contentRepository = contentRepository;
        this.recommendationService = recommendationService;
        this.detailRepository = detailRepository;
        this.traitService = traitService;
        this.turnTimeout = turnTimeout;
        this.clock = clock;
    }

    public DamiMessageResponse reply(DamiMessageRequest request, UUID userId, String deviceId) {
        limiter.acquire(limitKey(userId, deviceId));
        DamiMessageRequest req = withServerToday(request);

        Instant deadline = turnTimeout == null ? Instant.MAX : clock.instant().plus(turnTimeout);
        DamiTools tools = new DamiTools(recommendationService, detailRepository, contentRepository, traitService,
                MAX_TOOL_CALLS, clock, deadline);
        DamiModelReply reply = aiClient.reply(req, tools);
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
        List<String> suggestions = reply.suggestions() == null ? List.of()
                : reply.suggestions().stream().filter(StringUtils::hasText).map(String::strip).distinct()
                        .limit(MAX_SUGGESTIONS).toList();
        DamiMood mood = reply.mood() == null ? DamiMood.neutral : reply.mood();
        return new DamiMessageResponse(reply.text(), mood, places, actions, suggestions,
                readiness.missing(), readiness.readyToPlan(), List.of());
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

    /** 클라이언트 날짜로 과거 시작일 검증을 피하지 못하게, 하루 넘게 어긋나면 서버(서울) 날짜를 쓴다. */
    private DamiMessageRequest withServerToday(DamiMessageRequest request) {
        LocalDate serverToday = LocalDate.now(clock.withZone(SEOUL));
        if (request.today() != null && Math.abs(ChronoUnit.DAYS.between(serverToday, request.today())) <= 1) {
            return request;
        }
        return new DamiMessageRequest(request.message(), request.history(), request.trip(), serverToday,
                request.supportedCatalogIds());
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
