package travel_agency.pick_trip.infra.ai.dami;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;

import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.ai.chat.client.ChatClient;
import travel_agency.pick_trip.domain.basket.entity.TravelCondition;
import travel_agency.pick_trip.domain.dami.dto.request.DamiBasketItem;
import travel_agency.pick_trip.domain.dami.dto.request.DamiHistoryPlace;
import travel_agency.pick_trip.domain.dami.dto.request.DamiHistoryTurn;
import travel_agency.pick_trip.domain.dami.dto.request.DamiMessageRequest;
import travel_agency.pick_trip.domain.dami.dto.request.DamiTrip;
import travel_agency.pick_trip.domain.dami.dto.request.DamiTripDate;
import travel_agency.pick_trip.domain.dami.dto.response.DamiActionType;
import travel_agency.pick_trip.domain.dami.dto.response.DamiMood;
import travel_agency.pick_trip.domain.itinerary.scheduling.TravelMode;
import travel_agency.pick_trip.gloal.error.ErrorCode;
import travel_agency.pick_trip.gloal.error.exception.DamiException;

class ClaudeDamiClientTest {

    private final ClaudeDamiClient client = new ClaudeDamiClient(mock(ChatClient.class));

    private static DamiMessageRequest request() {
        var trip = new DamiTrip("HADONG", new DamiTripDate(LocalDate.of(2026, 12, 20), 2),
                TravelCondition.WITH_CHILD, List.of(TravelCondition.LESS_WALKING), List.of(TravelMode.CAR), null,
                List.of(new DamiBasketItem("126", "화개장터", null, null)));
        var history = List.of(new DamiHistoryTurn("하동 어때요?", "하동은 녹차밭이 좋아요.",
                List.of(new DamiHistoryPlace("777", "쌍계사", "HADONG"))));
        return new DamiMessageRequest("아이랑 갈 만한 곳 더 알려 줘", history, trip, LocalDate.of(2026, 12, 12));
    }

    @Test
    void userPrompt_containsTodayTripHistoryAndMessage() {
        String prompt = client.buildUserPrompt(request());

        assertThat(prompt).contains("[오늘] 2026-12-12 (토)\n", "[지금 여행 상태]", "하동", "2026-12-20", "2박",
                "화개장터 (126, 하동, 머무는 시간 기본)", "[이전 대화]", "사용자: 하동 어때요?", "담이: 하동은 녹차밭이 좋아요.",
                "- 쌍계사 (777, 하동)", "[이번 메시지]", "아이랑 갈 만한 곳 더 알려 줘");
        assertThat(prompt.indexOf("[오늘]")).isLessThan(prompt.indexOf("[지금 여행 상태]"));
        assertThat(prompt.indexOf("[지금 여행 상태]")).isLessThan(prompt.indexOf("[이전 대화]"));
        assertThat(prompt.indexOf("[이전 대화]")).isLessThan(prompt.indexOf("[이번 메시지]"));
    }

    private static String historySection(String prompt) {
        return prompt.substring(prompt.indexOf("[이전 대화]\n") + "[이전 대화]\n".length(), prompt.indexOf("\n[이번 메시지]"));
    }

    @Test
    void userPrompt_historyOverBudget_dropsOldestTurnsFirst() {
        List<DamiHistoryTurn> history = new java.util.ArrayList<>();
        for (int i = 0; i < 20; i++) {
            history.add(new DamiHistoryTurn("<u" + i + ">" + "가".repeat(900), "<d" + i + ">" + "나".repeat(900), null));
        }
        var trip = new DamiTrip(null, null, null, null, null, null, null);
        String section = historySection(client.buildUserPrompt(
                new DamiMessageRequest("안녕", history, trip, LocalDate.of(2026, 12, 12))));

        assertThat(section.length()).isLessThanOrEqualTo(ClaudeDamiClient.HISTORY_CHAR_BUDGET);
        assertThat(section).contains("<u19>", "<d19>", "<u17>").doesNotContain("<u0>", "<u10>");
        assertThat(section.indexOf("<u18>")).isLessThan(section.indexOf("<u19>"));
    }

    @Test
    void userPrompt_newestTurnLongerThanBudget_keptTruncated() {
        var history = List.of(new DamiHistoryTurn("<old>", null, null),
                new DamiHistoryTurn("<new>" + "가".repeat(9000), null, null));
        var trip = new DamiTrip(null, null, null, null, null, null, null);
        String section = historySection(client.buildUserPrompt(
                new DamiMessageRequest("안녕", history, trip, LocalDate.of(2026, 12, 12))));

        assertThat(section).startsWith("사용자: <new>").doesNotContain("<old>");
        assertThat(section.length()).isLessThanOrEqualTo(ClaudeDamiClient.HISTORY_CHAR_BUDGET);
    }

    @Test
    void userPrompt_usesKoreanLabels_notEnumNames() {
        String prompt = client.buildUserPrompt(request());

        assertThat(prompt).contains("아이와 함께", "걷기 적게");
        assertThat(prompt).doesNotContain("WITH_CHILD", "LESS_WALKING");
    }

    @Test
    void userPrompt_emptyTrip_usesDash() {
        var trip = new DamiTrip(null, null, null, null, null, null, null);
        String prompt = client.buildUserPrompt(new DamiMessageRequest("안녕", List.of(), trip, LocalDate.of(2026, 12, 12)));

        assertThat(prompt).contains("- 지역: -", "- 날짜: -", "- 동행: -", "- 바구니: -");
    }

    @Test
    void buildUserPrompt_includesDepartTimeAndItemEdits() {
        var trip = new DamiTrip("HADONG", null, null, null, null, java.time.LocalTime.of(10, 0),
                List.of(new DamiBasketItem("A", "최참판댁", "MUST_VISIT", 120),
                        new DamiBasketItem("B", "쌍계사", null, null),
                        new DamiBasketItem("C", "화개장터", " ", 30),
                        new DamiBasketItem("D", "녹차밭", "WEIRD", null)));
        String prompt = client.buildUserPrompt(new DamiMessageRequest("안녕", List.of(), trip, LocalDate.of(2026, 12, 12)));

        assertThat(prompt).contains("- 첫째 날 출발: 10:00", "최참판댁 (A, 하동, 꼭 가기, 머무는 시간 120분)",
                "쌍계사 (B, 하동, 머무는 시간 기본)", "화개장터 (C, 하동, 머무는 시간 30분)",
                "녹차밭 (D, 하동, WEIRD, 머무는 시간 기본)");
        assertThat(prompt).doesNotContain("null");

        var noTime = new DamiTrip(null, null, null, null, null, null, null);
        assertThat(client.buildUserPrompt(new DamiMessageRequest("안녕", List.of(), noTime, LocalDate.of(2026, 12, 12))))
                .contains("- 첫째 날 출발: -");
    }

    @Test
    void userPrompt_nullTitle_usesContentId() {
        var trip = new DamiTrip("HADONG", null, null, null, null, null, List.of(new DamiBasketItem("126", null, null, null)));
        String prompt = client.buildUserPrompt(new DamiMessageRequest("안녕", List.of(), trip, LocalDate.of(2026, 12, 12)));

        assertThat(prompt).contains("  - 126 (126, 하동, 머무는 시간 기본)").doesNotContain("null");
    }

    @Test
    void userPrompt_duplicateStylesAndModes_listedOnce() {
        var trip = new DamiTrip("HADONG", null, null,
                List.of(TravelCondition.LESS_WALKING, TravelCondition.LESS_WALKING),
                List.of(TravelMode.CAR, TravelMode.CAR), null, null);
        String prompt = client.buildUserPrompt(new DamiMessageRequest("안녕", List.of(), trip, LocalDate.of(2026, 12, 12)));

        assertThat(prompt).contains("- 스타일: 걷기 적게\n", "- 이동수단: CAR\n");
    }

    @Test
    void parse_unknownActionTypeAndUppercaseMood_tolerated() {
        String json = """
                {"text":"좋아요!","mood":"HAPPY","places":[{"contentId":"126","reason":"가까워요"}],
                 "actions":[{"type":"UNKNOWN_ACTION","contentIds":["126"]},{"type":"set_companion","companion":"with_child"}],
                 "suggestions":["더 보여 줘"]}
                """;

        DamiModelReply reply = client.parse(json);

        assertThat(reply.text()).isEqualTo("좋아요!");
        assertThat(reply.mood()).isEqualTo(DamiMood.happy);
        assertThat(reply.actions()).hasSize(2);
        assertThat(reply.actions().get(0).type()).isNull();
        assertThat(reply.actions().get(1).type()).isEqualTo(DamiActionType.SET_COMPANION);
        assertThat(reply.actions().get(1).toAction().companion()).isEqualTo(TravelCondition.WITH_CHILD);
        assertThat(reply.places()).extracting(DamiModelReply.ModelPlace::contentId).containsExactly("126");
    }

    @Test
    void parse_schemaShapedActionsWithNullAndEmptyFillers_tolerated() {
        // 스키마가 모든 action 필드를 required로 내보내므로 모델은 안 쓰는 필드를 null 이나 "" 로 채운다.
        String json = """
                ```json
                {"text":"날짜를 바꿨어요.","mood":"","places":[],
                 "actions":[
                   {"type":"SET_TRIP_DATE","region":null,"startDate":"2026-12-20","nights":2,"companion":null,
                    "styles":null,"travelModes":null,"contentIds":null},
                   {"type":"ADD_PLACES","region":"","startDate":"","nights":"","companion":"",
                    "styles":[],"travelModes":[],"contentIds":["126"]}],
                 "suggestions":[]}
                ```
                """;

        DamiModelReply reply = client.parse(json);

        assertThat(reply.mood()).isNull();
        assertThat(reply.actions()).hasSize(2);
        assertThat(reply.actions().get(0).toAction().startDate()).isEqualTo(LocalDate.of(2026, 12, 20));
        assertThat(reply.actions().get(0).toAction().nights()).isEqualTo(2);
        assertThat(reply.actions().get(1).type()).isEqualTo(DamiActionType.ADD_PLACES);
        assertThat(reply.actions().get(1).toAction().startDate()).isNull();
        assertThat(reply.actions().get(1).toAction().nights()).isNull();
        assertThat(reply.actions().get(1).toAction().companion()).isNull();
        assertThat(reply.actions().get(1).contentIds()).containsExactly("126");
    }

    @Test
    void outputFormat_listsCompanionCodes() {
        // companion 을 문자열로 받아 스키마에서 enum 값이 빠지므로 설명으로 허용 값을 알린다.
        String format = new org.springframework.ai.converter.BeanOutputConverter<>(DamiModelReply.class).getFormat();

        assertThat(format).contains("WITH_CHILD, WITH_PARENTS, WHOLE_FAMILY");
    }

    @Test
    void companion_nullClears_knownSets_unknownOrEmptyDropsAction() {
        String json = """
                {"text":"네","actions":[
                  {"type":"SET_COMPANION","companion":null},
                  {"type":"SET_COMPANION","companion":" with_parents "},
                  {"type":"SET_COMPANION","companion":"FRIENDS"},
                  {"type":"SET_COMPANION","companion":""}]}
                """;

        List<DamiModelReply.ModelAction> actions = client.parse(json).actions();

        assertThat(actions.get(0).toAction()).isNotNull().extracting(a -> a.companion()).isNull();
        assertThat(actions.get(1).toAction().companion()).isEqualTo(TravelCondition.WITH_PARENTS);
        assertThat(actions.get(2).toAction()).isNull();
        assertThat(actions.get(3).toAction()).isNull();
    }

    @Test
    void parse_unknownMood_readAsNull() {
        DamiModelReply reply = client.parse("{\"text\":\"네\",\"mood\":\"angry\"}");

        assertThat(reply.mood()).isNull();
    }

    @Test
    void parse_invalidJson_throwsProviderFailed() {
        assertThatThrownBy(() -> client.parse("이건 JSON이 아니에요"))
                .isInstanceOf(DamiException.class)
                .extracting("errorCode").isEqualTo(ErrorCode.DAMI_PROVIDER_FAILED);
    }

    @Test
    void parse_extraClosingBracketAfterReply_readsFirstJsonValue() {
        // 부품 카탈로그를 실은 요청에서 실제로 받은 모양: 답 객체 뒤에 짝 없는 ']'가 하나 더 붙는다.
        String json = """
                {"actions":[{"type":"SET_REGION","region":"HADONG"}],"mood":"happy",\
                "places":[{"contentId":"126070","reason":"폭포를 가볍게 둘러볼 수 있어요."}],\
                "suggestions":["누구와 가는지 알려 줄게요"],"text":"하동 여행 좋은 선택이에요!",\
                "ui":[{"component":"PlaceCard","contentIds":null,"question":null,"reason":null,"recommendId":null},\
                {"component":"CompanionPicker","contentIds":null,"question":null,"reason":null,"recommendId":null},\
                {"component":"DatePicker","contentIds":null,"question":null,"reason":null,"recommendId":null}]}]""";

        DamiModelReply reply = client.parse(json);

        assertThat(reply.text()).isEqualTo("하동 여행 좋은 선택이에요!");
        assertThat(reply.places()).hasSize(1);
        assertThat(reply.ui()).extracting(DamiModelReply.ModelUiBlock::component)
                .containsExactly("PlaceCard", "CompanionPicker", "DatePicker");
    }

    @Test
    void parse_strayClosersAfterReply_ignored() {
        DamiModelReply reply = client.parse("{\"text\":\"네\",\"mood\":\"happy\"}\n ] } ]\n");

        assertThat(reply.text()).isEqualTo("네");
    }

    @Test
    void parse_strayClosersInsideCodeFence_ignored() {
        DamiModelReply reply = client.parse("```json\n{\"text\":\"네\",\"ui\":[]}]\n```");

        assertThat(reply.text()).isEqualTo("네");
    }

    @Test
    void parse_textAfterCodeFence_throwsProviderFailed() {
        assertThatThrownBy(() -> client.parse("```json\n{\"text\":\"네\"}]\n```\n위 형식으로 답했어요."))
                .isInstanceOf(DamiException.class)
                .extracting("errorCode").isEqualTo(ErrorCode.DAMI_PROVIDER_FAILED);
    }

    @Test
    void parse_strayClosersInsideStringValue_kept() {
        DamiModelReply reply = client.parse("{\"text\":\"괄호 }] 와 따옴표 \\\" 도 글자예요\"}]");

        assertThat(reply.text()).isEqualTo("괄호 }] 와 따옴표 \" 도 글자예요");
    }

    @Test
    void parse_fieldsLeftAfterEarlyClose_throwsProviderFailed() {
        // 괄호를 일찍 닫아 뒤의 필드가 남은 답은 첫 객체만 받아들이면 장소·액션이 조용히 사라진다.
        String json = "{\"text\":\"하동으로 바꿨어요.\"},\"actions\":[{\"type\":\"SET_REGION\",\"region\":\"HADONG\"}]}";

        assertThatThrownBy(() -> client.parse(json))
                .isInstanceOf(DamiException.class)
                .extracting("errorCode").isEqualTo(ErrorCode.DAMI_PROVIDER_FAILED);
    }

    @Test
    void parse_twoObjects_throwsProviderFailed() {
        assertThatThrownBy(() -> client.parse("{\"text\":\"초안\"}{\"text\":\"최종\"}"))
                .isInstanceOf(DamiException.class)
                .extracting("errorCode").isEqualTo(ErrorCode.DAMI_PROVIDER_FAILED);
    }

    @Test
    void parse_textAfterReply_throwsProviderFailed() {
        assertThatThrownBy(() -> client.parse("{\"text\":\"네\"}\n위 형식으로 답했어요."))
                .isInstanceOf(DamiException.class)
                .extracting("errorCode").isEqualTo(ErrorCode.DAMI_PROVIDER_FAILED);
    }

    @Test
    void parse_truncatedJson_throwsProviderFailed() {
        assertThatThrownBy(() -> client.parse("{\"text\":\"네\",\"ui\":[{\"component\":\"PlaceCard\""))
                .isInstanceOf(DamiException.class)
                .extracting("errorCode").isEqualTo(ErrorCode.DAMI_PROVIDER_FAILED);
    }

    @Test
    void modelAction_unparsableDepartTime_dropsOnlyThatAction() {
        String json = """
                {"text":"네","actions":[
                  {"type":"SET_DEPART_TIME","departTime":"10시"},
                  {"type":"SET_DEPART_TIME","departTime":"25:00"},
                  {"type":"SET_DEPART_TIME","departTime":"9:5"},
                  {"type":"SET_DEPART_TIME","departTime":""},
                  {"type":"SET_DEPART_TIME","departTime":null},
                  {"type":"SET_COMPANION","companion":"WITH_CHILD","departTime":"10시"}]}
                """;

        List<DamiModelReply.ModelAction> actions = client.parse(json).actions();

        for (int i = 0; i < 5; i++) {
            assertThat(actions.get(i).toAction()).isNull();
        }
        assertThat(actions.get(5).toAction().companion()).isEqualTo(TravelCondition.WITH_CHILD);
        assertThat(actions.get(5).toAction().departTime()).isNull();
    }

    @Test
    void modelAction_departTimeWithSeconds_parsed() {
        List<DamiModelReply.ModelAction> actions = client.parse(
                "{\"text\":\"네\",\"actions\":[{\"type\":\"SET_DEPART_TIME\",\"departTime\":\"10:00:00\"},"
                        + "{\"type\":\"SET_DEPART_TIME\",\"departTime\":\"10:00\"}]}").actions();

        assertThat(actions.get(0).toAction().departTime()).isEqualTo(java.time.LocalTime.of(10, 0));
        assertThat(actions.get(1).toAction().departTime()).isEqualTo(java.time.LocalTime.of(10, 0));
    }

    @Test
    void parse_newItemFieldsWithFillersAndUnknownPriority_tolerated() {
        String json = """
                {"text":"네","actions":[
                  {"type":"SET_PRIORITY","contentIds":["126"],"priority":"HIGH","stayMinutes":"","departTime":""},
                  {"type":"SET_PRIORITY","contentIds":["126"],"priority":"must_visit","stayMinutes":null,"departTime":null},
                  {"type":"SET_STAY_MINUTES","contentIds":["126"],"priority":"","stayMinutes":90}]}
                """;

        List<DamiModelReply.ModelAction> actions = client.parse(json).actions();

        assertThat(actions).hasSize(3);
        assertThat(actions.get(0).priority()).isNull();
        assertThat(actions.get(2).priority()).isNull();
        assertThat(actions.get(2).toAction().stayMinutes()).isEqualTo(90);
    }

    @Test
    void modelAction_unparsableStayMinutes_dropsOnlyThatAction() {
        String json = """
                {"text":"네","actions":[
                  {"type":"SET_STAY_MINUTES","contentIds":["126"],"stayMinutes":"2시간"},
                  {"type":"SET_STAY_MINUTES","contentIds":["126"],"stayMinutes":"기본"},
                  {"type":"SET_STAY_MINUTES","contentIds":["126"],"stayMinutes":90.5},
                  {"type":"SET_STAY_MINUTES","contentIds":["126"],"stayMinutes":null},
                  {"type":"SET_STAY_MINUTES","contentIds":["126"],"stayMinutes":"120"},
                  {"type":"SET_COMPANION","companion":"WITH_CHILD","stayMinutes":"2시간"}]}
                """;

        List<DamiModelReply.ModelAction> actions = client.parse(json).actions();

        for (int i = 0; i < 4; i++) {
            assertThat(actions.get(i).toAction()).isNull();
        }
        assertThat(actions.get(4).toAction().stayMinutes()).isEqualTo(120);
        assertThat(actions.get(5).toAction().companion()).isEqualTo(TravelCondition.WITH_CHILD);
        assertThat(actions.get(5).toAction().stayMinutes()).isNull();
    }

    @Test
    void modelAction_unparsableNights_dropsOnlyThatAction() {
        String json = """
                {"text":"네","actions":[
                  {"type":"SET_TRIP_DATE","startDate":"2026-12-20","nights":"2박"},
                  {"type":"SET_TRIP_DATE","startDate":"2026-12-20","nights":1.5},
                  {"type":"SET_TRIP_DATE","startDate":"2026-12-20","nights":null},
                  {"type":"SET_COMPANION","companion":"WITH_CHILD","nights":"2박"}]}
                """;

        List<DamiModelReply.ModelAction> actions = client.parse(json).actions();

        for (int i = 0; i < 3; i++) {
            assertThat(actions.get(i).toAction()).isNull();
        }
        assertThat(actions.get(3).toAction().companion()).isEqualTo(TravelCondition.WITH_CHILD);
        assertThat(actions.get(3).toAction().nights()).isNull();
    }

    @Test
    void modelAction_numericStringNights_parsed() {
        List<DamiModelReply.ModelAction> actions = client.parse(
                "{\"text\":\"네\",\"actions\":[{\"type\":\"SET_TRIP_DATE\",\"startDate\":\"2026-12-20\",\"nights\":\"2\"}]}")
                .actions();

        assertThat(actions.get(0).toAction().nights()).isEqualTo(2);
    }

    @Test
    void modelAction_dayTripAndBlankNights() {
        String json = """
                {"text":"네","actions":[
                  {"type":"SET_TRIP_DATE","startDate":"2026-12-20","nights":"0"},
                  {"type":"SET_TRIP_DATE","startDate":"2026-12-20","nights":""}]}
                """;

        List<DamiModelReply.ModelAction> actions = client.parse(json).actions();

        assertThat(actions.get(0).toAction().nights()).isZero();
        assertThat(actions.get(1).toAction()).isNull();
    }

    @Test
    void modelAction_unparsableStartDate_parsesWithNullDate() {
        String json = """
                {"text":"네","actions":[
                  {"type":"SET_TRIP_DATE","startDate":"내일","nights":2},
                  {"type":"ADD_PLACES","startDate":"미정","contentIds":["126"]}]}
                """;

        List<DamiModelReply.ModelAction> actions = client.parse(json).actions();

        assertThat(actions.get(0).toAction().startDate()).isNull();
        assertThat(actions.get(1).toAction().contentIds()).containsExactly("126");
    }

    @Test
    void modelAction_singleDigitHour_parsed() {
        List<DamiModelReply.ModelAction> actions = client.parse(
                "{\"text\":\"네\",\"actions\":[{\"type\":\"SET_DEPART_TIME\",\"departTime\":\"9:00\"}]}").actions();

        assertThat(actions.get(0).toAction().departTime()).isEqualTo(java.time.LocalTime.of(9, 0));
    }

    @Test
    void systemPrompt_withUi_appendsGuide() {
        assertThat(client.systemPrompt(true))
                .startsWith(ClaudeDamiClient.SYSTEM_PROMPT)
                .contains(ClaudeDamiClient.UI_GUIDE);
        assertThat(client.systemPrompt(false)).isEqualTo(ClaudeDamiClient.SYSTEM_PROMPT);
    }

    @Test
    void outputFormat_withoutUi_omitsUiField() {
        // 구버전 앱·설정 꺼짐이면 부품 안내를 빼고 ui 도 요구하지 않는다.
        assertThat(client.outputFormat(false)).doesNotContain("\"ui\"", "PlaceCard")
                .contains("\"suggestions\"", "WITH_CHILD, WITH_PARENTS, WHOLE_FAMILY");
        assertThat(client.outputFormat(true)).contains("\"ui\"", "PlaceCard", "\"suggestions\"");
    }

    @Test
    void uiGuide_doesNotTellModelToEmptySuggestions() {
        // 서버가 조립 후 AskDami 가 남았을 때만 칩을 비운다. 모델이 미리 비우면 AskDami 가 버려질 때 둘 다 사라진다.
        assertThat(ClaudeDamiClient.UI_GUIDE).doesNotContain("suggestions는 빈 배열");
    }

    @Test
    void systemPrompt_companionAskedOnce() {
        assertThat(ClaudeDamiClient.SYSTEM_PROMPT).contains("이미 물었으면 다시 묻지 않습니다");
    }

    @Test
    void parse_readsUiBlocks() {
        DamiModelReply reply = client.parse("{\"text\":\"안녕\",\"ui\":[{\"component\":\"DatePicker\"},"
                + "{\"component\":\"AskDami\",\"question\":\"1박이면 충분해?\"},{\"component\":\"Nope\"}]}");

        assertThat(reply.ui()).extracting(DamiModelReply.ModelUiBlock::component)
                .containsExactly("DatePicker", "AskDami", "Nope");
        assertThat(reply.ui().get(1).question()).isEqualTo("1박이면 충분해?");
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "{\"component\":\"DatePicker\"}",
            "[\"PlaceCard\",\"DatePicker\"]",
            "\"PlaceCard\"",
            "\"\"",
            "[{\"component\":\"PlaceCompare\",\"contentIds\":\"1,2\"}]",
            "[{\"component\":\"AskDami\",\"question\":{\"x\":1}}]"})
    void parse_malformedUi_keepsRestOfReply(String ui) {
        // ui 형식이 어긋나도 답 전체를 502로 버리지 않는다. 어긋난 부품만 빠진다.
        String json = "{\"text\":\"안녕하세요\",\"mood\":\"happy\",\"places\":[{\"contentId\":\"126\",\"reason\":\"가까워요\"}],"
                + "\"actions\":[{\"type\":\"SET_REGION\",\"region\":\"HADONG\"}],\"suggestions\":[\"더 보여 줘\"],"
                + "\"ui\":" + ui + "}";

        DamiModelReply reply = client.parse(json);

        assertThat(reply.text()).isEqualTo("안녕하세요");
        assertThat(reply.mood()).isEqualTo(DamiMood.happy);
        assertThat(reply.places()).extracting(DamiModelReply.ModelPlace::contentId).containsExactly("126");
        assertThat(reply.actions()).extracting(DamiModelReply.ModelAction::type).containsExactly(DamiActionType.SET_REGION);
        assertThat(reply.suggestions()).containsExactly("더 보여 줘");
        assertThat(reply.ui()).isNullOrEmpty();
    }

    @Test
    void parse_mixedUiArray_keepsOnlyGoodBlocks() {
        String json = """
                {"text":"네","ui":[
                  "PlaceCard",
                  {"component":"PlaceCompare","contentIds":"1,2"},
                  {"component":"DatePicker"},
                  {"component":"AskDami","question":{"x":1}},
                  null,
                  {"component":"AskDami","question":"1박이면 충분해?"}]}
                """;

        DamiModelReply reply = client.parse(json);

        assertThat(reply.text()).isEqualTo("네");
        assertThat(reply.ui()).extracting(DamiModelReply.ModelUiBlock::component)
                .containsExactly("DatePicker", "AskDami");
        assertThat(reply.ui().get(1).question()).isEqualTo("1박이면 충분해?");
    }

    @Test
    void outputFormat_withUi_describesUiBlockFields() {
        // 너그러운 해석을 붙여도 모델이 보는 ui 스키마는 그대로여야 한다.
        assertThat(client.outputFormat(true)).contains("\"ui\"", "\"component\"", "\"recommendId\"", "\"question\"",
                "PlaceCompare일 때 비교할 두 곳의 contentId", "AskDami일 때 사용자가 이어서 물어볼 질문(30자 이내 한 줄)");
    }

    @Test
    void parse_withoutUi_isNull() {
        DamiModelReply reply = client.parse("{\"text\":\"안녕\"}");

        assertThat(reply.ui()).isNull();
    }
}
