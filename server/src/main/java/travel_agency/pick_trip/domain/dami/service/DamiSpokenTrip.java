package travel_agency.pick_trip.domain.dami.service;

import java.time.DateTimeException;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.MatchResult;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import travel_agency.pick_trip.domain.dami.dto.request.DamiHistoryTurn;
import travel_agency.pick_trip.domain.dami.dto.request.DamiMessageRequest;
import travel_agency.pick_trip.domain.dami.dto.response.DamiAction;
import travel_agency.pick_trip.domain.dami.dto.response.DamiActionType;
import travel_agency.pick_trip.domain.dami.dto.response.DamiPlace;
import travel_agency.pick_trip.domain.dami.ui.DamiUiAssembler;
import travel_agency.pick_trip.domain.region.Region;

/**
 * 모델은 "1월 11일로 정했어요"라고 말하면서 이미 지난 날짜나 모르는 지역을 내기도 한다.
 * 그대로 버리면 사용자가 같은 질문을 또 받으므로, 사용자가 분명히 말한 값으로 채운다.
 * 잘못 정하는 것보다 한 번 더 묻는 편이 나아, 조금이라도 애매하면 채우지 않는다.
 */
final class DamiSpokenTrip {

    private static final Pattern DATE = Pattern.compile("(?<!\\d)(\\d{1,2})\\s*월\\s*(\\d{1,2})\\s*일");
    /** 출발일로 말한 꼴. "11일까지", "11일은", "11일 이후"처럼 다른 말이 붙으면 출발일인지 모른다. */
    private static final Pattern START = Pattern.compile(DATE.pattern()
            + "(?:\\s*\\([월화수목금토일](?:요일)?\\))?"
            + "(?:(?:에|부터|로|이요|이야|이에요)(?![가-힣])|\\s*(?:출발|[,.!]|\\d{1,2}\\s*박(?![스물자])|당일치기|\\z|"
            + Arrays.stream(Region.values()).map(Region::getName).collect(Collectors.joining("|")) + "))");
    /** "2박스", "제1박물관"은 박 수가 아니다. */
    private static final Pattern NIGHTS = Pattern.compile(
            "(?<!\\d)(\\d{1,2})\\s*박(?![스물자])(?:\\s*\\d{1,2}\\s*일)?|당일치기");
    /** 날짜와 박 수를 빼고도 남은 날짜. "11일이나 12일"처럼 어느 날인지 모른다. */
    private static final Pattern OTHER_DAY = Pattern.compile("\\d\\s*[월일]");
    private static final Pattern YEAR = Pattern.compile("(\\d{2,4})\\s*년");
    private static final Pattern NEGATED = Pattern.compile(
            "말고|빼고|빼 ?줘|제외|싫|취소|아니|아닌|(?<!동)안 ?(?:돼|되|가)|못 ?(?:가|갈)|어려[워우]");
    /** 가정, 고민, 지난 이야기, 돌아오는 날, 남의 여행, 음력. */
    private static final Pattern NOT_A_PLAN = Pattern.compile(
            "만약|고민|다른 날|음력|(?:가|다|이|라)면(?![가-힣])|작년|내후년|다녀왔|갔|돌아오|도착|끝나|[간온]대");

    private DamiSpokenTrip() {}

    /**
     * 모델이 낸 action 에서 검증기가 받을 수 없는 날짜와 지역을 사용자가 말한 값으로 바꾼다. 빠뜨린 지역은 더하지만,
     * 날짜는 더하지 않는다. "1월 11일에 축제 있어?"처럼 묻기만 한 말과 가릴 수 없다.
     * 유효한 값은 건드리지 않으며, 채운 것도 모델이 낸 것과 똑같이 검증기를 거쳐야 한다.
     *
     * @param chosenParts 모델이 고른 부품 이름
     * @param places      이번 답에서 추천한 곳
     */
    static List<DamiAction> complete(DamiMessageRequest request, String modelText, Set<String> chosenParts,
                                     List<DamiAction> proposed, List<DamiPlace> places) {
        List<DamiAction> completed = new ArrayList<>(proposed);
        replace(completed, region(request, ofType(proposed, DamiActionType.SET_REGION), places));
        // 달력을 골랐으면 모델이 날짜를 묻는 중이다.
        if (!chosenParts.contains(DamiUiAssembler.DATE_PICKER)) {
            replace(completed, tripDate(request, modelText, ofType(proposed, DamiActionType.SET_TRIP_DATE)));
        }
        return completed;
    }

    /**
     * 사용자가 정한 박 수. 이번 메시지, 모델이 낸 값, 지금 여행, 가장 최근에 박 수를 말한 이력 순서로 본다. 모르면 null.
     */
    static Integer nights(DamiMessageRequest request, List<DamiAction> proposed) {
        List<Integer> spoken = spokenNights(request.message());
        if (spoken.size() == 1 && !NEGATED.matcher(request.message()).find()) {
            return usable(spoken.getFirst()) ? spoken.getFirst() : null;
        }
        List<DamiAction> dates = ofType(proposed, DamiActionType.SET_TRIP_DATE);
        if (!dates.isEmpty() && usable(dates.getLast().nights())) {
            return dates.getLast().nights();
        }
        if (!spoken.isEmpty()) {
            return null;
        }
        if (request.trip().tripDate() != null) {
            return request.trip().tripDate().nights();
        }
        for (DamiHistoryTurn turn : request.history().reversed()) {
            List<Integer> before = spokenNights(turn.user());
            if (!before.isEmpty()) {
                return before.size() == 1 && usable(before.getFirst()) && !NEGATED.matcher(turn.user()).find()
                        ? before.getFirst() : null;
            }
        }
        return null;
    }

    private static List<DamiAction> ofType(List<DamiAction> actions, DamiActionType type) {
        return actions.stream().filter(action -> action.type() == type).toList();
    }

    private static void replace(List<DamiAction> actions, DamiAction filled) {
        if (filled != null) {
            actions.removeIf(action -> action.type() == filled.type());
            actions.add(filled);
        }
    }

    /** 채울 지역 action. 모델이 유효한 값을 냈거나 어느 지역인지 모르면 null. */
    private static DamiAction region(DamiMessageRequest request, List<DamiAction> regions, List<DamiPlace> places) {
        if (regions.stream().anyMatch(action -> DamiTools.parseRegion(action.region()) != null)
                || NEGATED.matcher(request.message()).find()) {
            return null;
        }
        List<Region> spoken = Arrays.stream(Region.values())
                .filter(region -> request.message().contains(region.getName())).toList();
        if (spoken.size() != 1 || !(regions.isEmpty() ? recommendedOnly(spoken.getFirst(), request, places)
                : mayMean(regions.getLast().region(), spoken.getFirst()))) {
            return null;
        }
        return action(DamiActionType.SET_REGION, spoken.getFirst().name(), null, null, regions);
    }

    /** 모델이 낸 모르는 값이 이 지역을 가리킬 수 있는지. "안동"처럼 다른 지역 이름이면 아니다. */
    private static boolean mayMean(String value, Region region) {
        return value == null || value.chars().noneMatch(Character::isLetter)
                || value.contains(region.getName()) || value.toUpperCase(Locale.ROOT).contains(region.name());
    }

    /** 모델이 지역을 정하려 했는지 모를 때는, 지역 없이 그 지역만 추천했고 담아 둔 곳이 없어야 한다(지역을 정하면 바구니가 빈다). */
    private static boolean recommendedOnly(Region region, DamiMessageRequest request, List<DamiPlace> places) {
        return DamiActionValidator.tryRegion(request.trip().region()) == null
                && DamiReadiness.basketAfter(request.trip(), List.of()).isEmpty()
                && !places.isEmpty()
                && places.stream().allMatch(place -> region.name().equals(place.content().region()));
    }

    /** 채울 날짜 action. 모델이 날짜를 내지 않았거나 유효한 값을 냈거나, 시작일이나 박 수를 모르면 null. */
    private static DamiAction tripDate(DamiMessageRequest request, String modelText, List<DamiAction> dates) {
        LocalDate today = request.today();
        if (dates.isEmpty()
                || dates.stream().anyMatch(date -> usable(date.startDate(), today) && usable(date.nights()))) {
            return null;
        }
        LocalDate start = usable(dates.getLast().startDate(), today) ? dates.getLast().startDate()
                : spokenStart(request.message(), modelText, today);
        Integer nights = nights(request, dates);
        return start == null || nights == null ? null : action(DamiActionType.SET_TRIP_DATE, null, start, nights, dates);
    }

    /** 이번 메시지가 말한 출발일. 모델도 같은 날짜를 말했을 때만 쓴다. 애매해서 되물었다면 그 판단을 뒤집지 않는다. */
    private static LocalDate spokenStart(String message, String modelText, LocalDate today) {
        List<MatchResult> dates = DATE.matcher(message).results().toList();
        if (dates.size() != 1 || !START.matcher(message).find()
                || NEGATED.matcher(message).find() || NOT_A_PLAN.matcher(message).find()
                || OTHER_DAY.matcher(NIGHTS.matcher(DATE.matcher(message).replaceAll(" ")).replaceAll(" ")).find()) {
            return null;
        }
        int month = Integer.parseInt(dates.getFirst().group(1));
        int day = Integer.parseInt(dates.getFirst().group(2));
        boolean confirmed = DATE.matcher(modelText).results()
                .anyMatch(date -> Integer.parseInt(date.group(1)) == month && Integer.parseInt(date.group(2)) == day);
        LocalDate start = confirmed ? upcoming(month, day, today) : null;
        return start != null && fitsSpokenYear(message, start, today) ? start : null;
    }

    private static List<Integer> spokenNights(String text) {
        return NIGHTS.matcher(text).results()
                .map(match -> match.group(1) == null ? 0 : Integer.parseInt(match.group(1))).toList();
    }

    private static boolean usable(Integer nights) {
        return nights != null && nights >= 0 && nights <= DamiActionValidator.MAX_NIGHTS;
    }

    private static boolean usable(LocalDate startDate, LocalDate today) {
        return startDate != null && !startDate.isBefore(today);
    }

    /** 오늘 이후 가장 가까운 그 날. 1년 안에 없는 날짜면 null. */
    private static LocalDate upcoming(int month, int day, LocalDate today) {
        for (int year = today.getYear(); year <= today.getYear() + 1; year++) {
            try {
                LocalDate date = LocalDate.of(year, month, day);
                if (!date.isBefore(today)) {
                    return date;
                }
            } catch (DateTimeException e) {
                // 그해에 없는 날짜다.
            }
        }
        return null;
    }

    private static boolean fitsSpokenYear(String message, LocalDate start, LocalDate today) {
        Matcher year = YEAR.matcher(message);
        return (!year.find() || Integer.parseInt(year.group(1)) % 100 == start.getYear() % 100)
                && (!message.contains("올해") || start.getYear() == today.getYear())
                && (!message.contains("내년") || start.getYear() == today.getYear() + 1);
    }

    /** 이유는 모델이 틀리게 낸 action 에 적은 것을 이어 쓴다. */
    private static DamiAction action(DamiActionType type, String region, LocalDate startDate, Integer nights,
                                     List<DamiAction> replaced) {
        return new DamiAction(type, region, startDate, nights, null, null, null, null, null, null, null,
                replaced.isEmpty() ? null : replaced.getLast().reason());
    }
}
