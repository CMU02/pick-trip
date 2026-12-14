package travel_agency.pick_trip.domain.dami.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.BDDMockito.given;
import static org.mockito.BDDMockito.willThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import travel_agency.pick_trip.domain.content.entity.ContentCategory;
import travel_agency.pick_trip.domain.content.entity.DataStatus;
import travel_agency.pick_trip.domain.content.entity.TravelContent;
import travel_agency.pick_trip.domain.content.repository.ContentDetailRepository;
import travel_agency.pick_trip.domain.content.repository.TravelContentRepository;
import travel_agency.pick_trip.domain.content.service.ContentTraitService;
import travel_agency.pick_trip.domain.dami.dto.request.DamiBasketItem;
import travel_agency.pick_trip.domain.dami.dto.request.DamiMessageRequest;
import travel_agency.pick_trip.domain.dami.dto.request.DamiTrip;
import travel_agency.pick_trip.domain.dami.dto.response.DamiAction;
import travel_agency.pick_trip.domain.dami.dto.response.DamiActionType;
import travel_agency.pick_trip.domain.dami.dto.response.DamiMessageResponse;
import travel_agency.pick_trip.domain.dami.dto.response.DamiMissing;
import travel_agency.pick_trip.domain.dami.dto.response.DamiMood;
import travel_agency.pick_trip.domain.recommendation.service.RecommendationService;
import travel_agency.pick_trip.domain.region.Region;
import travel_agency.pick_trip.gloal.error.ErrorCode;
import travel_agency.pick_trip.gloal.error.exception.DamiException;
import travel_agency.pick_trip.infra.ai.dami.DamiAiClient;
import travel_agency.pick_trip.infra.ai.dami.DamiModelReply;
import travel_agency.pick_trip.infra.ai.dami.DamiModelReply.ModelAction;
import travel_agency.pick_trip.infra.ai.dami.DamiModelReply.ModelPlace;

class DamiServiceTest {

    private static final UUID USER_ID = UUID.randomUUID();

    private static final LocalDate TODAY = LocalDate.of(2026, 12, 12);
    private static final Clock CLOCK = Clock.fixed(Instant.parse("2026-12-12T03:00:00Z"), ZoneId.of("Asia/Seoul"));

    private final DamiAiClient aiClient = mock(DamiAiClient.class);
    private final DamiActionValidator validator = mock(DamiActionValidator.class);
    private final DamiUsageLimiter limiter = mock(DamiUsageLimiter.class);
    private final TravelContentRepository contents = mock(TravelContentRepository.class);
    private DamiService service;

    @BeforeEach
    void setUp() {
        service = new DamiService(aiClient, validator, limiter, contents, mock(RecommendationService.class),
                mock(ContentDetailRepository.class), mock(ContentTraitService.class), Duration.ofSeconds(45), CLOCK);
        given(validator.validate(any(), any(), any())).willReturn(List.of());
    }

    private static DamiMessageRequest request(LocalDate today, String... basketIds) {
        var basket = java.util.Arrays.stream(basketIds).map(id -> new DamiBasketItem(id, id, null, null)).toList();
        return new DamiMessageRequest("안녕", List.of(), new DamiTrip("HADONG", null, null, null, null, null, basket), today);
    }

    private static DamiModelReply reply(List<ModelPlace> places, List<ModelAction> actions, List<String> suggestions) {
        return new DamiModelReply("안녕하세요!", DamiMood.happy, places, actions, suggestions);
    }

    private static TravelContent content(String id, DataStatus status) {
        return TravelContent.builder().sourceContentId(id).title("장소" + id).region(Region.HADONG)
                .category(ContentCategory.NATURE).contentTypeId("12").latitude(35.0).longitude(127.0)
                .dataStatus(status).build();
    }

    @Test
    void reply_unknownPlaceIds_droppedFromCards() {
        given(aiClient.reply(any(), any())).willReturn(reply(List.of(
                new ModelPlace("2", "둘"), new ModelPlace("fake", "가짜"), new ModelPlace("3", "비활성"),
                new ModelPlace("1", "하나")), List.of(), List.of()));
        given(contents.findAllById(anyList())).willReturn(List.of(
                content("1", DataStatus.ACTIVE), content("2", DataStatus.ACTIVE), content("3", DataStatus.INACTIVE)));

        DamiMessageResponse res = service.reply(request(TODAY), USER_ID, null);

        assertThat(res.places()).extracting(p -> p.content().contentId()).containsExactly("2", "1");
        assertThat(res.places()).extracting(p -> p.reason()).containsExactly("둘", "하나");
    }

    @Test
    void reply_cardsDeduplicatedAndCappedAtTwelve() {
        List<ModelPlace> places = new java.util.ArrayList<>();
        places.add(new ModelPlace("1", "처음"));
        places.add(new ModelPlace("1", "중복"));
        List<TravelContent> found = new java.util.ArrayList<>();
        for (int i = 1; i <= 15; i++) {
            if (i > 1) {
                places.add(new ModelPlace(String.valueOf(i), "이유" + i));
            }
            found.add(content(String.valueOf(i), DataStatus.ACTIVE));
        }
        given(aiClient.reply(any(), any())).willReturn(reply(places, List.of(), List.of()));
        given(contents.findAllById(anyList())).willReturn(found);

        DamiMessageResponse res = service.reply(request(TODAY), USER_ID, null);

        assertThat(res.places()).hasSize(12);
        assertThat(res.places()).extracting(p -> p.content().contentId())
                .containsExactly("1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12");
        assertThat(res.places().get(0).reason()).isEqualTo("처음");
    }

    @Test
    void reply_guestWithoutDeviceId_throwsBeforeCallingModel() {
        assertThatThrownBy(() -> service.reply(request(TODAY), null, null))
                .extracting("errorCode").isEqualTo(ErrorCode.DAMI_DEVICE_ID_REQUIRED);
        assertThatThrownBy(() -> service.reply(request(TODAY), null, " "))
                .isInstanceOf(DamiException.class)
                .extracting("errorCode").isEqualTo(ErrorCode.DAMI_DEVICE_ID_REQUIRED);
        assertThatThrownBy(() -> service.reply(request(TODAY), null, "x".repeat(65)))
                .extracting("errorCode").isEqualTo(ErrorCode.DAMI_DEVICE_ID_REQUIRED);

        verifyNoInteractions(limiter, aiClient);
    }

    @Test
    void reply_limitExceeded_doesNotCallModel() {
        willThrow(new DamiException(ErrorCode.DAMI_RATE_LIMITED)).given(limiter).acquire("d:device-1");

        assertThatThrownBy(() -> service.reply(request(TODAY), null, "device-1"))
                .extracting("errorCode").isEqualTo(ErrorCode.DAMI_RATE_LIMITED);

        verifyNoInteractions(aiClient);
    }

    @Test
    void reply_userKey_usesUserId() {
        given(aiClient.reply(any(), any())).willReturn(reply(null, null, null));

        service.reply(request(TODAY), USER_ID, null);

        verify(limiter).acquire("u:" + USER_ID);
    }

    @Test
    void reply_computesMissingFromValidatedActions() {
        var proposed = List.of(new DamiAction(DamiActionType.ADD_PLACES, null, null, null, null, null, null,
                List.of("2", "fake"), null, null, null));
        var validated = List.of(new DamiAction(DamiActionType.ADD_PLACES, null, null, null, null, null, null,
                List.of("2"), null, null, null));
        var modelActions = List.of(new ModelAction(DamiActionType.ADD_PLACES, null, null, null, null, null, null,
                List.of("2", "fake"), null, null, null));
        given(aiClient.reply(any(), any())).willReturn(reply(List.of(), modelActions, List.of()));
        given(validator.validate(eq(proposed), any(), eq(TODAY))).willReturn(validated);

        DamiMessageResponse res = service.reply(request(TODAY, "1"), USER_ID, null);

        assertThat(res.actions()).isEqualTo(validated);
        // 바구니 1 + 검증된 ADD 1 = 2곳이라 PLACES는 빠지고, 날짜만 남는다.
        assertThat(res.missing()).containsExactly(DamiMissing.TRIP_DATE);
        assertThat(res.readyToPlan()).isFalse();
    }

    @Test
    void reply_trimsSuggestionsToThree() {
        given(aiClient.reply(any(), any())).willReturn(reply(List.of(), List.of(), List.of("a", "b", "c", "d")));

        assertThat(service.reply(request(TODAY), USER_ID, null).suggestions()).containsExactly("a", "b", "c");
    }

    @Test
    void reply_unknownCompanion_actionDroppedBeforeValidation() {
        var modelActions = List.of(
                new ModelAction(DamiActionType.SET_COMPANION, null, null, null, "FRIENDS", null, null, null, null, null, null),
                new ModelAction(DamiActionType.SET_TRIP_DATE, null, TODAY.toString(), "1", null, null, null, null, null, null, null));
        given(aiClient.reply(any(), any())).willReturn(reply(List.of(), modelActions, List.of()));

        service.reply(request(TODAY), USER_ID, null);

        verify(validator).validate(eq(List.of(
                new DamiAction(DamiActionType.SET_TRIP_DATE, null, TODAY, 1, null, null, null, null, null, null, null))), any(), any());
    }

    @Test
    void reply_toolsCarryTurnDeadline() {
        service = new DamiService(aiClient, validator, limiter, contents, mock(RecommendationService.class),
                mock(ContentDetailRepository.class), mock(ContentTraitService.class), Duration.ofSeconds(-1), CLOCK);
        given(aiClient.reply(any(), any())).willReturn(reply(null, null, null));

        service.reply(request(TODAY), USER_ID, null);

        ArgumentCaptor<DamiTools> tools = ArgumentCaptor.forClass(DamiTools.class);
        verify(aiClient).reply(any(), tools.capture());
        assertThatThrownBy(() -> tools.getValue().listRegions()).isInstanceOf(DamiTurnTimeoutException.class);
    }

    @Test
    void reply_suggestionsStrippedAndDistinct() {
        given(aiClient.reply(any(), any())).willReturn(
                reply(List.of(), List.of(), List.of(" a ", "a", " ", "b\n", "b", "c", "d")));

        assertThat(service.reply(request(TODAY), USER_ID, null).suggestions()).containsExactly("a", "b", "c");
    }

    @Test
    void reply_nullCardReason_emptyString() {
        given(aiClient.reply(any(), any())).willReturn(reply(List.of(new ModelPlace("1", null)), List.of(), List.of()));
        given(contents.findAllById(anyList())).willReturn(List.of(content("1", DataStatus.ACTIVE)));

        assertThat(service.reply(request(TODAY), USER_ID, null).places()).extracting(p -> p.reason())
                .containsExactly("");
    }

    @Test
    void reply_nullMood_neutral() {
        given(aiClient.reply(any(), any())).willReturn(new DamiModelReply("네", null, null, null, null));

        DamiMessageResponse res = service.reply(request(TODAY), USER_ID, null);

        assertThat(res.mood()).isEqualTo(DamiMood.neutral);
        assertThat(res.places()).isEmpty();
        assertThat(res.suggestions()).isEmpty();
    }

    @Test
    void reply_blankText_throwsProviderFailed() {
        given(aiClient.reply(any(), any())).willReturn(new DamiModelReply(" ", DamiMood.happy, null, null, null));

        assertThatThrownBy(() -> service.reply(request(TODAY), USER_ID, null))
                .extracting("errorCode").isEqualTo(ErrorCode.DAMI_PROVIDER_FAILED);
    }

    @Test
    void reply_farTodayReplacedWithServerDate() {
        given(aiClient.reply(any(), any())).willReturn(reply(null, null, null));

        service.reply(request(LocalDate.of(2020, 1, 1)), USER_ID, null);

        ArgumentCaptor<DamiMessageRequest> sent = ArgumentCaptor.forClass(DamiMessageRequest.class);
        verify(aiClient).reply(sent.capture(), any());
        assertThat(sent.getValue().today()).isEqualTo(TODAY);
        verify(validator).validate(any(), any(), eq(TODAY));
    }

    @Test
    void reply_todayWithinOneDay_kept() {
        given(aiClient.reply(any(), any())).willReturn(reply(null, null, null));
        LocalDate tomorrow = TODAY.plusDays(1);

        service.reply(request(tomorrow), USER_ID, null);

        verify(validator).validate(any(), any(), eq(tomorrow));
    }
}
