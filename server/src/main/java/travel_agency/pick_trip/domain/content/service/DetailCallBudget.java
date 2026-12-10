package travel_agency.pick_trip.domain.content.service;

/** 한 번의 수집 실행에서 쓸 수 있는 TourAPI 상세 호출 수(일일 할당량 보호). 실패한 호출도 차감된다. */
public final class DetailCallBudget {

    private int remaining;

    public DetailCallBudget(int maxCalls) {
        this.remaining = maxCalls;
    }

    /** 남은 호출 수가 {@code calls} 이상이면 차감하고 true, 아니면 차감 없이 false. */
    public boolean tryConsume(int calls) {
        if (remaining < calls) {
            return false;
        }
        remaining -= calls;
        return true;
    }

    /** 남은 호출을 모두 소진해 이번 실행의 상세 호출을 멈춘다. */
    public void exhaust() {
        remaining = 0;
    }

    public int remaining() {
        return remaining;
    }
}
