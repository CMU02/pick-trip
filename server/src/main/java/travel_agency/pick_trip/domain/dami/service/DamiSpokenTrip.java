package travel_agency.pick_trip.domain.dami.service;

import java.time.DateTimeException;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Set;
import java.util.regex.MatchResult;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import travel_agency.pick_trip.domain.dami.dto.request.DamiMessageRequest;
import travel_agency.pick_trip.domain.dami.dto.response.DamiAction;
import travel_agency.pick_trip.domain.dami.dto.response.DamiActionType;
import travel_agency.pick_trip.domain.dami.dto.response.DamiPlace;
import travel_agency.pick_trip.domain.region.Region;

/**
 * 모델은 가끔 "1월 11일로 정했어요"라고 말만 하고 action 을 빠뜨린다. 이번 메시지에 분명히 있는 날짜와 지역만 대신 채운다.
 * 잘못 정하는 것보다 한 번 더 묻는 편이 나아, 조금이라도 애매하면 채우지 않는다.
 */
final class DamiSpokenTrip {

    private static final Pattern DATE = Pattern.compile("(?<!\\d)(\\d{1,2})\\s*월\\s*(\\d{1,2})\\s*일");
    private static final Pattern NIGHTS = Pattern.compile("(?<!\\d)(\\d{1,2})\\s*박(?:\\s*\\d{1,2}\\s*일)?|당일치기");
    /** 날짜와 박 수를 빼고도 남은 날짜. "11일이나 12일"처럼 어느 날인지 모른다. */
    private static final Pattern OTHER_DAY = Pattern.compile("\\d\\s*[월일]");
    private static final Pattern YEAR = Pattern.compile("(\\d{4})\\s*년");
    /** 부정, 가정, 지난 이야기. */
    private static final Pattern NOT_A_PLAN = Pattern.compile("말고|빼고|빼 ?줘|제외|취소|아니|아닌|(?<!동)안 ?(?:돼|되|가)|못 ?(?:가|갈)|어려[워우]"
            + "|만약|(?:가|다|이|라)면(?![가-힣])|작년|지난해|내후년|다녀왔|갔");

    private DamiSpokenTrip() {}

    /**
     * 모델이 빠뜨린 날짜와 지역 action. 모델이 낸 것과 똑같이 검증기를 거쳐야 한다.
     *
     * @param proposed 모델이 낸 action 의 종류
     * @param places   이번 답에서 추천한 곳
     */
    static List<DamiAction> missed(DamiMessageRequest request, Set<DamiActionType> proposed, List<DamiPlace> places) {
        List<DamiAction> missed = new ArrayList<>();
        if (!proposed.contains(DamiActionType.SET_REGION)) {
            Region region = region(request, places);
            if (region != null) {
                missed.add(action(DamiActionType.SET_REGION, region.name(), null, null));
            }
        }
        if (!proposed.contains(DamiActionType.SET_TRIP_DATE) && request.trip().tripDate() == null) {
            addTripDate(request.message(), request.today(), missed);
        }
        return missed;
    }

    /** 이번 메시지가 말한 지역과 추천한 곳의 지역이 하나로 같을 때만 정한다. */
    private static Region region(DamiMessageRequest request, List<DamiPlace> places) {
        // 지역을 정하면 바구니가 비므로 담아 둔 곳이 있으면 건드리지 않는다.
        if (DamiActionValidator.tryRegion(request.trip().region()) != null || places.isEmpty()
                || !DamiReadiness.basketAfter(request.trip(), List.of()).isEmpty()) {
            return null;
        }
        List<Region> spoken = Arrays.stream(Region.values()).filter(r -> request.message().contains(r.getName())).toList();
        return spoken.size() == 1
                && places.stream().allMatch(place -> spoken.getFirst().name().equals(place.content().region()))
                ? spoken.getFirst() : null;
    }

    private static void addTripDate(String message, LocalDate today, List<DamiAction> missed) {
        List<MatchResult> dates = DATE.matcher(message).results().toList();
        List<MatchResult> nights = NIGHTS.matcher(message).results().toList();
        if (dates.size() != 1 || nights.size() != 1 || NOT_A_PLAN.matcher(message).find()
                || OTHER_DAY.matcher(NIGHTS.matcher(DATE.matcher(message).replaceAll(" ")).replaceAll(" ")).find()) {
            return;
        }
        LocalDate start = upcoming(Integer.parseInt(dates.getFirst().group(1)),
                Integer.parseInt(dates.getFirst().group(2)), today);
        if (start == null || !fitsSpokenYear(message, start, today)) {
            return;
        }
        String count = nights.getFirst().group(1);
        missed.add(action(DamiActionType.SET_TRIP_DATE, null, start, count == null ? 0 : Integer.parseInt(count)));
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
        return (!year.find() || Integer.parseInt(year.group(1)) == start.getYear())
                && (!message.contains("내년") || start.getYear() == today.getYear() + 1);
    }

    private static DamiAction action(DamiActionType type, String region, LocalDate startDate, Integer nights) {
        return new DamiAction(type, region, startDate, nights, null, null, null, null, null, null, null);
    }
}
