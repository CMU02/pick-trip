package travel_agency.pick_trip.domain.dami.service;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.stream.Collectors;
import lombok.extern.slf4j.Slf4j;
import org.springframework.ai.tool.annotation.Tool;
import org.springframework.ai.tool.annotation.ToolParam;
import travel_agency.pick_trip.domain.basket.entity.TravelCondition;
import travel_agency.pick_trip.domain.content.entity.ContentCategory;
import travel_agency.pick_trip.domain.content.entity.DataStatus;
import travel_agency.pick_trip.domain.content.entity.FamilyTag;
import travel_agency.pick_trip.domain.content.entity.TravelContent;
import travel_agency.pick_trip.domain.content.repository.ContentDetailRepository;
import travel_agency.pick_trip.domain.content.repository.TravelContentRepository;
import travel_agency.pick_trip.domain.content.service.ContentTraitService;
import travel_agency.pick_trip.domain.content.service.ContentTraits;
import travel_agency.pick_trip.domain.dami.closed.DamiClosedDays;
import travel_agency.pick_trip.domain.dami.closed.TripPeriod;
import travel_agency.pick_trip.domain.recommendation.dto.response.RecommendedItem;
import travel_agency.pick_trip.domain.recommendation.service.MapBounds;
import travel_agency.pick_trip.domain.recommendation.service.RecommendationCriteria;
import travel_agency.pick_trip.domain.recommendation.service.RecommendationService;
import travel_agency.pick_trip.domain.region.Region;

/**
 * 담이(Haiku)가 tool calling 으로 부르는 콘텐츠 DB 조회 도구. DB만 읽고, 호출 한도·턴 시간 초과 말고는 예외를 던지지 않는다.
 * 호출 카운터가 턴 단위라 Spring 빈이 아니라 턴마다 새로 만든다.
 */
@Slf4j
public class DamiTools {

    private static final int DEFAULT_SIZE = 5;
    private static final int MAX_SIZE = 12;
    private static final int MAX_NIGHTS = 30;
    private static final int MAX_CLOSED_NAMES = 3;
    private static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");
    private static final ToolNotice LIMIT = new ToolNotice("도구 호출 한도에 닿았어요. 지금까지의 정보로 답하세요.");
    private static final ToolNotice UNKNOWN_PLACE = new ToolNotice(
            "이 contentId의 장소를 찾지 못했어요. findPlaces로 다시 찾아 그 결과의 contentId를 쓰세요.");
    private static final ToolNotice NO_DETAIL = new ToolNotice(
            "이 장소는 운영시간·주차 같은 상세 정보가 아직 없어요. 모른다고 말하고 상세 화면을 안내하세요.");

    private static final ToolNotice NO_MAP = new ToolNotice(
            "지금 보는 지도 범위를 알 수 없어요. 여행 지역이 정해졌으면 nearMap 없이 그 지역 전체에서 다시 찾고, 지역 전체에서 골랐다고 말하세요. "
                    + "지역이 없으면 지금 보는 곳을 알 수 없다고 말하고 지역별 대표 장소를 찾아 보여 주세요.");
    private static final ToolNotice EMPTY_MAP = new ToolNotice(
            "지금 보는 지도 안에는 맞는 장소가 없어요. 여행 지역이 정해졌으면 nearMap 없이 그 지역 전체에서 다시 찾고, 지역 전체로 넓혀 찾았다고 말하세요. "
                    + "지역이 없으면 이 근처에는 안내할 장소가 없다고 말하고 지역별 대표 장소를 찾아 보여 주세요.");

    public record RegionInfo(String id, String name, String provinceName, String intro) {}

    public record PlaceHit(String contentId, String title, String category, String address, String reason,
                           String walkingLevel) {}

    public record PlaceDetail(String contentId, String title, String address, String useTime, String restDate,
                              String parking, String babyCarriage, String useFee, String indoorOutdoor,
                              String walkingLevel, List<String> familyTags) {}

    public record ToolNotice(String notice) {}

    private final RecommendationService recommendationService;
    private final ContentDetailRepository detailRepository;
    private final TravelContentRepository contentRepository;
    private final ContentTraitService traitService;
    private final int maxCalls;
    private final Clock clock;
    private final Instant deadline;
    /** 앱이 지금 보는 지도 범위. 모르면 null 이다. */
    private final MapBounds mapBounds;
    /** null 이면 휴무를 거르지 않는다. */
    private final DamiClosedDays closedDays;
    /** 요청이 알려 준 여행 기간. 모르면 null 이다. */
    private final TripPeriod period;
    private final AtomicInteger calls = new AtomicInteger();
    private final Set<String> nearMapIds = ConcurrentHashMap.newKeySet();

    /** 턴 시간 상한 없이 만든다. */
    public DamiTools(RecommendationService recommendationService, ContentDetailRepository detailRepository,
                     TravelContentRepository contentRepository, ContentTraitService traitService, int maxCalls) {
        this(recommendationService, detailRepository, contentRepository, traitService, maxCalls,
                Clock.systemUTC(), Instant.MAX);
    }

    public DamiTools(RecommendationService recommendationService, ContentDetailRepository detailRepository,
                     TravelContentRepository contentRepository, ContentTraitService traitService, int maxCalls,
                     Clock clock, Instant deadline) {
        this(recommendationService, detailRepository, contentRepository, traitService, maxCalls, clock, deadline, null);
    }

    public DamiTools(RecommendationService recommendationService, ContentDetailRepository detailRepository,
                     TravelContentRepository contentRepository, ContentTraitService traitService, int maxCalls,
                     Clock clock, Instant deadline, MapBounds mapBounds) {
        this(recommendationService, detailRepository, contentRepository, traitService, maxCalls, clock, deadline,
                mapBounds, null, null);
    }

    public DamiTools(RecommendationService recommendationService, ContentDetailRepository detailRepository,
                     TravelContentRepository contentRepository, ContentTraitService traitService, int maxCalls,
                     Clock clock, Instant deadline, MapBounds mapBounds, DamiClosedDays closedDays,
                     TripPeriod period) {
        this.recommendationService = recommendationService;
        this.detailRepository = detailRepository;
        this.contentRepository = contentRepository;
        this.traitService = traitService;
        this.maxCalls = maxCalls;
        this.clock = clock;
        this.deadline = deadline;
        this.mapBounds = mapBounds;
        this.closedDays = closedDays;
        this.period = period;
    }

    /** 이번 턴에 지도 범위 안에서 찾은 장소 id. */
    Set<String> nearMapIds() {
        return Set.copyOf(nearMapIds);
    }

    /** 이번 턴에 부른 도구 수. */
    int callCount() {
        return calls.get();
    }

    /** 턴 시간 상한이 지났으면 루프를 끊는다. 한도를 넘으면 안내를 돌려주고, 안내를 두 번 받고도 또 부르면 루프를 끊는다. */
    private boolean overLimit() {
        if (clock.instant().isAfter(deadline)) {
            throw new DamiTurnTimeoutException();
        }
        int n = calls.incrementAndGet();
        if (n > maxCalls + 2) {
            throw new DamiToolLimitExceededException();
        }
        return n > maxCalls;
    }

    @Tool(description = "지원하는 여행 지역(id, 이름, 광역 자치단체, 한 줄 소개) 목록을 돌려준다.")
    public Object listRegions() {
        if (overLimit()) {
            return LIMIT;
        }
        return Arrays.stream(Region.values())
                .map(r -> new RegionInfo(r.name(), r.getName(), r.getProvinceName(), r.getIntro()))
                .toList();
    }

    @Tool(description = "지역이나 지금 보는 지도 안에서 장소를 찾는다. 키워드는 장소 이름에 포함된 것만 남긴다. 장소 id는 이 결과의 contentId만 쓴다. "
            + "walkingLevel은 걷는 부담이다(EASY 적음, MODERATE 보통, HARD 오래 걷거나 험함, 없으면 모름). "
            + "HARD인 곳을 가볍게 걷기 좋다고 소개하지 않는다.")
    public Object findPlaces(
            @ToolParam(description = "지역 id 또는 이름 (listRegions 결과). nearMap이 true가 아니면 꼭 넣는다", required = false) String region,
            @ToolParam(description = "장소 이름에 포함될 키워드", required = false) String keyword,
            @ToolParam(description = "FOOD, FESTIVAL, ATTRACTION, CULTURE, NATURE, EXPERIENCE 중 하나", required = false) String category,
            @ToolParam(description = "여행 조건 (WITH_CHILD, WITH_PARENTS, WHOLE_FAMILY, LESS_WALKING, NATURE_FOCUSED, EXPERIENCE_FOCUSED, FOOD_FOCUSED, INDOOR_ALTERNATIVE)", required = false) List<String> conditions,
            @ToolParam(description = "결과에서 뺄 장소 id", required = false) List<String> excludeIds,
            @ToolParam(description = "결과 개수 (기본 5, 최대 12)", required = false) Integer size,
            @ToolParam(description = "true면 region과 상관없이 사용자가 지금 보는 지도 안에서만 찾는다. "
                    + "\"이 근처\", \"여기\", \"지금 보이는\"처럼 지도를 가리키는 말이거나, "
                    + "지도 근처를 찾던 대화에서 조건만 바꿔 다시 고를 때 쓴다", required = false) Boolean nearMap,
            @ToolParam(description = "이번 메시지에서 새로 말한 여행 시작일 yyyy-MM-dd. [지금 여행 상태]의 날짜를 쓰면 비운다",
                    required = false) String startDate,
            @ToolParam(description = "이번 메시지에서 새로 말한 박 수", required = false) Integer nights) {
        if (overLimit()) {
            return LIMIT;
        }
        boolean inMap = Boolean.TRUE.equals(nearMap);
        if (inMap && mapBounds == null) {
            return NO_MAP;
        }
        Region r = parseRegion(region);
        if (!inMap && r == null) {
            return new ToolNotice("지원하지 않는 지역이에요. listRegions로 지원 지역을 확인하세요.");
        }
        ContentCategory parsedCategory = parseCategory(category);
        if (parsedCategory == null && category != null && !category.isBlank()) {
            return new ToolNotice("모르는 category예요. " + Arrays.toString(ContentCategory.values())
                    + " 중 하나로 다시 부르거나 category를 빼세요.");
        }
        int n = size == null ? DEFAULT_SIZE : Math.max(1, Math.min(size, MAX_SIZE));
        Set<String> modelExcluded = cleanIds(excludeIds);
        Set<String> closed = closedIds(inMap ? null : r, searchPeriod(startDate, nights));
        Set<String> excluded = modelExcluded;
        if (!closed.isEmpty()) {
            excluded = new HashSet<>(closed);
            if (modelExcluded != null) {
                excluded.addAll(modelExcluded);
            }
        }
        var travelConditions = parseConditions(conditions);
        var items = search(inMap ? null : r,
                new RecommendationCriteria(1, travelConditions, excluded, n, parsedCategory), keyword);
        // 이름으로 물은 곳이 쉬어서 빠졌는데 빈 결과만 주면 모델이 없는 곳이라고 말한다.
        if (items.isEmpty() && !closed.isEmpty() && keyword != null && !keyword.isBlank()) {
            var hidden = search(inMap ? null : r,
                    new RecommendationCriteria(1, travelConditions, modelExcluded, n, parsedCategory), keyword);
            if (!hidden.isEmpty()) {
                return closedNotice(hidden);
            }
        }
        if (inMap) {
            if (items.isEmpty()) {
                return EMPTY_MAP;
            }
            items.forEach(i -> nearMapIds.add(i.content().contentId()));
        }
        // 추천 점수와 같은 저장 값을 읽는다. RecommendedItem에 넣으면 추천 API 응답이 바뀐다.
        var traits = traitService.findTraits(items.stream().map(i -> i.content().contentId()).toList());
        return items.stream()
                .map(i -> new PlaceHit(i.content().contentId(), i.content().title(),
                        i.content().category() == null ? null : i.content().category().name(),
                        i.content().address(), i.reason(),
                        walkingLevel(traits.get(i.content().contentId()))))
                .toList();
    }

    @Tool(description = "장소 한 곳의 운영시간·휴무·주차·유모차·이용요금·실내외·걷기 난이도·가족 태그를 돌려준다.")
    public Object getPlaceDetail(@ToolParam(description = "findPlaces 결과의 contentId") String contentId) {
        if (overLimit()) {
            return LIMIT;
        }
        if (contentId == null || contentId.isBlank()) {
            return UNKNOWN_PLACE;
        }
        contentId = contentId.strip();
        var detail = detailRepository.findById(contentId).orElse(null);
        var content = contentRepository.findById(contentId).orElse(null);
        if (content == null || content.getDataStatus() != DataStatus.ACTIVE) {
            return UNKNOWN_PLACE;
        }
        if (detail == null) {
            return NO_DETAIL;
        }
        // 검수 필드(태그 컬렉션)는 지연 로딩이라 트랜잭션을 가진 traitService 로 읽는다.
        var traits = traitService.findTraits(Set.of(contentId)).get(contentId);
        return new PlaceDetail(contentId, content.getTitle(), content.getAddress(), detail.getUseTime(),
                detail.getRestDate(), detail.getParking(), detail.getChkBabyCarriage(), detail.getUseFee(),
                traits == null || traits.indoorOutdoor() == null ? null : traits.indoorOutdoor().name(),
                walkingLevel(traits),
                traits == null ? List.of() : traits.familyTags().stream().map(FamilyTag::name).sorted().toList());
    }

    /** 이번 메시지의 날짜가 쓸 만하면 여행 기간보다 먼저 쓴다. 시작일을 끝내 모르면 null. */
    private TripPeriod searchPeriod(String startDate, Integer nights) {
        LocalDate start = upcomingDate(startDate);
        Integer newNights = nights != null && nights >= 0 && nights <= MAX_NIGHTS ? nights : null;
        if (start == null && newNights == null) {
            return period;
        }
        if (start == null) {
            return period == null ? null : new TripPeriod(period.startDate(), newNights);
        }
        if (newNights == null) {
            newNights = period == null ? 0 : period.nights();
        }
        return new TripPeriod(start, newNights);
    }

    /** 형식이 틀렸거나 지난 날짜면 null. 서버 시간대와 상관없이 서울의 오늘과 견준다. */
    private LocalDate upcomingDate(String value) {
        if (value == null) {
            return null;
        }
        try {
            LocalDate date = LocalDate.parse(value.strip());
            return date.isBefore(LocalDate.now(clock.withZone(SEOUL))) ? null : date;
        } catch (DateTimeParseException e) {
            return null;
        }
    }

    /** @param region null 이면 지금 보는 지도 범위에서 찾는다 */
    private List<RecommendedItem> search(Region region, RecommendationCriteria criteria, String keyword) {
        return region == null ? recommendationService.recommend(mapBounds, criteria, keyword)
                : recommendationService.recommend(region, criteria, keyword);
    }

    /**
     * 여행 내내 쉬는 곳. 결과 개수를 자르기 전에 빠져야 해서 추천에 넘기기 전에 구한다.
     *
     * @param region null 이면 지금 보는 지도 범위에서 찾는다
     */
    private Set<String> closedIds(Region region, TripPeriod trip) {
        if (closedDays == null || trip == null) {
            return Set.of();
        }
        try {
            var places = region != null
                    ? contentRepository.findByRegionAndDataStatus(region, DataStatus.ACTIVE)
                    : contentRepository.findByDataStatusAndLatitudeBetweenAndLongitudeBetween(DataStatus.ACTIVE,
                            mapBounds.south(), mapBounds.north(), mapBounds.west(), mapBounds.east());
            return closedDays.closedThroughout(places.stream().map(TravelContent::getSourceContentId).toList(), trip);
        } catch (RuntimeException e) {
            // 휴무를 못 읽어도 추천은 해야 한다.
            log.warn("담이 휴무 확인 실패, 거르지 않고 추천: {}", e.getClass().getSimpleName());
            return Set.of();
        }
    }

    private static ToolNotice closedNotice(List<RecommendedItem> items) {
        String names = items.stream()
                .limit(MAX_CLOSED_NAMES)
                .map(i -> "\"" + i.content().title() + "\"")
                .collect(Collectors.joining(", "));
        return new ToolNotice(names + " 장소는 여행 날짜에 모두 쉬어요. 없다고 하지 말고 그 날짜에 쉰다고 말하세요. "
                + "다른 곳을 권하려면 keyword 없이 다시 찾으세요.");
    }

    private static String walkingLevel(ContentTraits traits) {
        return traits == null || traits.walkingLevel() == null ? null : traits.walkingLevel().name();
    }

    private static Set<String> cleanIds(List<String> ids) {
        if (ids == null) {
            return null;
        }
        Set<String> out = new HashSet<>();
        for (String id : ids) {
            if (id != null && !id.isBlank()) {
                out.add(id.strip());
            }
        }
        return out;
    }

    private static Region parseRegion(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        String v = value.strip();
        return Arrays.stream(Region.values())
                .filter(r -> r.name().equalsIgnoreCase(v) || r.getName().equals(v))
                .findFirst().orElse(null);
    }

    private static ContentCategory parseCategory(String value) {
        if (value == null) {
            return null;
        }
        try {
            return ContentCategory.valueOf(value.strip().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    private static Set<TravelCondition> parseConditions(List<String> values) {
        Set<TravelCondition> out = new HashSet<>();
        if (values == null) {
            return out;
        }
        for (String v : values) {
            try {
                out.add(TravelCondition.valueOf(v.strip().toUpperCase(Locale.ROOT)));
            } catch (IllegalArgumentException | NullPointerException ignored) {
                // 알 수 없는 조건은 무시한다
            }
        }
        return out;
    }
}
