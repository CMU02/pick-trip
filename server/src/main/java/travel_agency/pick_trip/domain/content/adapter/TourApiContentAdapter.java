package travel_agency.pick_trip.domain.content.adapter;

import feign.FeignException;
import feign.RetryableException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.stereotype.Component;
import travel_agency.pick_trip.domain.content.client.TourApiLiveClient;
import travel_agency.pick_trip.domain.content.client.dto.TourApiDetailCommonResponse;
import travel_agency.pick_trip.domain.content.client.dto.TourApiDetailImageResponse;
import travel_agency.pick_trip.domain.content.client.dto.TourApiDetailIntroResponse;
import travel_agency.pick_trip.domain.content.client.dto.TourApiListResponse;
import travel_agency.pick_trip.domain.content.client.dto.TourApiLocationListResponse;
import travel_agency.pick_trip.domain.content.client.dto.TourApiResponse;
import travel_agency.pick_trip.domain.content.dto.request.ContentListRequest;
import travel_agency.pick_trip.domain.content.dto.response.ContentDetailResponse;
import travel_agency.pick_trip.domain.content.dto.response.ContentListResponse;
import travel_agency.pick_trip.domain.content.dto.response.NearbyContentResponse.NearbyContentItem;
import travel_agency.pick_trip.domain.region.Region;
import travel_agency.pick_trip.gloal.error.ErrorCode;
import travel_agency.pick_trip.gloal.error.exception.ContentException;

@Slf4j
@Component
public class TourApiContentAdapter {

    /** locationBasedList2 {@code radius} 상한(m). TourAPI 스펙상 20km 를 넘는 값은 거부된다. */
    private static final int LOCATION_RADIUS_MAX_METERS = 20_000;
    /** TourAPI {@code arrange} 코드 — E: 거리순. */
    private static final String ARRANGE_BY_DISTANCE = "E";

    /** 답이 없거나 5xx 를 받은 뒤 TourAPI를 부르지 않고 쉬는 시간. 막힌 동안 요청마다 기다리지 않게 한다. */
    static final Duration PAUSE = Duration.ofSeconds(30);
    /** 상세 3콜 중 다음 콜을 시작할 수 있는 시각의 상한. 마지막 콜이 5초를 다 써도 앱의 10초 안에 끝난다. */
    static final Duration DETAIL_START_LIMIT = Duration.ofSeconds(3);

    private final TourApiLiveClient tourApiClient;
    private final TourApiContentMapper mapper;
    private final Clock clock;
    private volatile Instant pausedUntil = Instant.MIN;

    @Autowired
    public TourApiContentAdapter(TourApiLiveClient tourApiClient, TourApiContentMapper mapper) {
        this(tourApiClient, mapper, Clock.systemUTC());
    }

    TourApiContentAdapter(TourApiLiveClient tourApiClient, TourApiContentMapper mapper, Clock clock) {
        this.tourApiClient = tourApiClient;
        this.mapper = mapper;
        this.clock = clock;
    }

    public ContentListResponse fetchList(ContentListRequest request, Region region) {
        requireNotPaused();
        int pageNo = request.page() + 1;
        String effectiveContentTypeId = ContentTypeCategory.resolveContentTypeId(
                request.contentTypeId(), request.indoorOnly(), request.companion()
        );
        try {
            TourApiListResponse raw;
            if (request.keyword() != null && !request.keyword().isBlank()) {
                raw = tourApiClient.searchByKeyword(
                        request.keyword(),
                        region.getLDongRegnCd(),
                        region.getLDongSignguCd(),
                        effectiveContentTypeId,
                        pageNo,
                        request.size()
                );
            } else {
                raw = tourApiClient.getAreaBasedList(
                        region.getLDongRegnCd(),
                        region.getLDongSignguCd(),
                        effectiveContentTypeId,
                        pageNo,
                        request.size()
                );
            }
            requireUsable(raw);
            return mapper.toListResponse(raw, request.page(), request.size(), region);
        } catch (FeignException e) {
            throw providerFailed(e);
        }
    }

    /**
     * 좌표·반경 기반 주변 콘텐츠 조회. 로컬 적재분으로 답할 수 없을 때({@code travel_contents}에 기준 콘텐츠·좌표·주변 행이 없음)
     * {@link travel_agency.pick_trip.domain.content.service.ContentService}가 폴백으로 호출한다.
     * 기준 콘텐츠 제외·비MVP 타입 제외 후 거리순 상위 {@code size}개를 반환하도록 여유분을 요청한다.
     */
    public List<NearbyContentItem> fetchNearby(
            String originContentId, double latitude, double longitude, double radiusKm, int size) {
        requireNotPaused();
        int radiusMeters = (int) Math.min(Math.round(radiusKm * 1000.0), LOCATION_RADIUS_MAX_METERS);
        try {
            TourApiLocationListResponse raw = tourApiClient.getLocationBasedList(
                    String.valueOf(longitude),
                    String.valueOf(latitude),
                    radiusMeters,
                    ARRANGE_BY_DISTANCE,
                    1,
                    size * 2
            );
            requireUsable(raw);
            return mapper.toNearbyItems(raw, originContentId, size);
        } catch (FeignException e) {
            throw providerFailed(e);
        }
    }

    /**
     * 상세 조회. 한 건에 {@code detailCommon2}·{@code detailIntro2}·{@code detailImage2} 로 3콜이 나가므로
     * TourAPI 일일 요청 한도를 아끼기 위해 {@code contentId} 기준으로 캐시한다.
     * 예외는 캐시되지 않으므로 일시적 실패(429)나 {@code CONTENT_NOT_FOUND} 가 굳지 않는다.
     * 소개·사진만 오류로 오면 받은 만큼을 {@link PartialContentDetailException}에 담아 던져, 캐시에 남기지 않는다.
     */
    @Cacheable("contentDetail")
    public ContentDetailResponse fetchDetail(String contentId) {
        requireNotPaused();
        Instant startLimit = clock.instant().plus(DETAIL_START_LIMIT);
        try {
            TourApiDetailCommonResponse common = tourApiClient.getDetailCommon(contentId);
            requireUsable(common);

            boolean isEmpty = common.response().body() == null
                    || common.response().body().items() == null
                    || common.response().body().items().item() == null
                    || common.response().body().items().item().isEmpty();

            if (isEmpty) {
                throw new ContentException(ErrorCode.CONTENT_NOT_FOUND);
            }

            String contentTypeId = common.response().body().items().item().get(0).contenttypeid();
            requireBefore(startLimit);
            TourApiDetailIntroResponse intro = tourApiClient.getDetailIntro(contentId, contentTypeId);
            requireBefore(startLimit);
            TourApiDetailImageResponse image = tourApiClient.getDetailImage(contentId);

            ContentDetailResponse detail = mapper.toDetailResponse(common, intro, image);
            if (!isUsable(intro) || !isUsable(image)) {
                throw new PartialContentDetailException(detail);
            }
            return detail;
        } catch (FeignException e) {
            throw providerFailed(e);
        }
    }

    private void requireNotPaused() {
        if (clock.instant().isBefore(pausedUntil)) {
            throw new ContentException(ErrorCode.CONTENT_PROVIDER_FAILED);
        }
    }

    private void requireBefore(Instant startLimit) {
        if (clock.instant().isAfter(startLimit)) {
            log.warn("[TourAPI] 상세 조회가 {}초를 넘겨 멈춥니다", DETAIL_START_LIMIT.toSeconds());
            pause();
            throw new ContentException(ErrorCode.CONTENT_PROVIDER_FAILED);
        }
    }

    private static void requireUsable(TourApiResponse raw) {
        if (!isUsable(raw)) {
            throw new ContentException(ErrorCode.CONTENT_PROVIDER_FAILED);
        }
    }

    /** 한도 초과·키 오류는 HTTP 200 으로 온다. 본문이 비었거나 {@code response} 가 없는 응답도 결과로 볼 수 없다. */
    private static boolean isUsable(TourApiResponse raw) {
        if (raw == null || raw.response() == null || raw.isError()) {
            log.warn("[TourAPI] 오류 응답 code={}", raw == null ? null : raw.resultCode());
            return false;
        }
        return true;
    }

    private ContentException providerFailed(FeignException e) {
        // 예외 메시지에는 인증키가 든 전체 주소가 있어 종류와 상태만 남긴다.
        Throwable reason = e.getCause() != null ? e.getCause() : e;
        log.warn("[TourAPI] 호출 실패 {} status={}", reason.getClass().getSimpleName(), e.status());
        // 연결 실패·시간 초과·5xx 만 여기에 해당한다. 바로 돌아오는 한도 초과(429·200 본문)는 쉬지 않아도 늦지 않다.
        if (e instanceof RetryableException) {
            pause();
        }
        return new ContentException(ErrorCode.CONTENT_PROVIDER_FAILED);
    }

    private void pause() {
        pausedUntil = clock.instant().plus(PAUSE);
    }
}
